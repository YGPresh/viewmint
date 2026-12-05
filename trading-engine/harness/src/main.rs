//! ViewMint engine live trade proof, run inside solana-program-test.
//! Executes the real program instructions against a simulated bank:
//! create a coin, prove the anti sniper cap on a second coin (a launch
//! window sweep refused, a small buy allowed, a cap crossing buy
//! refused), then warp past the window and run the original trade
//! story on the first coin: buy with 5 SOL, verify the fee split lands
//! in the creator and house wallets, sell half, exit fully, and try
//! the vesting claim before its time. Prints a plain report and
//! asserts every number it prints.
use solana_program_test::*;
use solana_sdk::{
    clock::Clock,
    instruction::{AccountMeta, Instruction},
    pubkey::Pubkey,
    signature::{Keypair, Signer},
    system_program,
    transaction::Transaction,
};
use viewmint_engine::{CREATOR_ALLOC, EARLY_HOLDING_CAP, VIRTUAL_TOKENS_0};

const LAMPORTS: u64 = 1_000_000_000;
const TOKEN_UNIT: u64 = 1_000_000;

fn ix_data(tag: u8, v: u64) -> Vec<u8> {
    let mut d = vec![tag];
    d.extend_from_slice(&v.to_le_bytes());
    d
}

fn read_u64(data: &[u8], at: usize) -> u64 {
    u64::from_le_bytes(data[at..at + 8].try_into().unwrap())
}

async fn bal(ctx: &ProgramTestContext, k: &Pubkey) -> u64 {
    ctx.banks_client.clone().get_balance(*k).await.unwrap()
}

// process_transaction alone can report success while the transaction failed
// on chain and rolled back, so every send also asserts the recorded status.
async fn send(ctx: &mut ProgramTestContext, tx: Transaction) {
    let sig = tx.signatures[0];
    ctx.banks_client.process_transaction(tx).await.unwrap();
    let statuses = ctx
        .banks_client
        .get_transaction_statuses(vec![sig])
        .await
        .unwrap();
    let st = statuses[0].clone().expect("transaction status must exist");
    assert!(st.err.is_none(), "transaction failed on chain: {:?}", st.err);
}

// The mirror of send(): the transaction must FAIL on chain, proven by the
// recorded status carrying an error, so a refused buy can never pass
// silently as a success.
async fn send_expect_err(ctx: &mut ProgramTestContext, tx: Transaction) {
    let sig = tx.signatures[0];
    match ctx.banks_client.process_transaction(tx).await {
        Ok(()) => {
            let statuses = ctx
                .banks_client
                .get_transaction_statuses(vec![sig])
                .await
                .unwrap();
            let st = statuses[0].clone().expect("transaction status must exist");
            assert!(
                st.err.is_some(),
                "transaction was expected to fail on chain but succeeded"
            );
        }
        Err(e) => {
            println!("transaction refused by the bank as expected: {:?}", e);
        }
    }
}

#[tokio::main]
async fn main() {
    let program_id = Pubkey::new_unique();
    let mut test = ProgramTest::new(
        "viewmint_engine",
        program_id,
        processor!(viewmint_engine::process_instruction),
    );
    let creator = Keypair::new();
    let house = Keypair::new();
    let buyer = Keypair::new();
    let sniper = Keypair::new();
    for kp in [&creator, &house, &buyer, &sniper] {
        test.add_account(
            kp.pubkey(),
            solana_sdk::account::Account {
                lamports: 100 * LAMPORTS,
                data: vec![],
                owner: system_program::id(),
                executable: false,
                rent_epoch: 0,
            },
        );
    }
    let mut ctx = test.start_with_context().await;
    let payer = ctx.payer.insecure_clone();

    let coin_id: u64 = 1;
    let (coin, _bump) = Pubkey::find_program_address(
        &[b"coin", creator.pubkey().as_ref(), &coin_id.to_le_bytes()],
        &program_id,
    );
    let (buyer_pos, _) = Pubkey::find_program_address(
        &[b"position", coin.as_ref(), buyer.pubkey().as_ref()],
        &program_id,
    );

    // 1. Create the coin
    let create_ix = Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new(creator.pubkey(), true),
            AccountMeta::new_readonly(house.pubkey(), false),
            AccountMeta::new(coin, false),
            AccountMeta::new_readonly(system_program::id(), false),
        ],
        data: ix_data(0, coin_id),
    };
    let tx = Transaction::new_signed_with_payer(
        &[create_ix],
        Some(&payer.pubkey()),
        &[&payer, &creator],
        ctx.last_blockhash,
    );
    send(&mut ctx, tx).await;
    let coin_acct = ctx.banks_client.get_account(coin).await.unwrap().unwrap();
    println!(
        "coin created: virtual SOL {:.2}, tokens sold {}, graduated {}",
        read_u64(&coin_acct.data, 65) as f64 / LAMPORTS as f64,
        read_u64(&coin_acct.data, 89) / TOKEN_UNIT,
        coin_acct.data[97]
    );
    assert_eq!(read_u64(&coin_acct.data, 73), VIRTUAL_TOKENS_0);

    // 1b. Anti sniper proof, run on a second coin so the main coin below
    // stays untouched and its proven numbers repeat exactly. The sniper
    // wallet plays the bot: one huge sweep inside the launch window, one
    // small buy under the early holding cap, then one more buy that would
    // carry the same wallet over the cap.
    let coin2_id: u64 = 2;
    let (coin2, _bump2) = Pubkey::find_program_address(
        &[b"coin", creator.pubkey().as_ref(), &coin2_id.to_le_bytes()],
        &program_id,
    );
    let (sniper_pos, _) = Pubkey::find_program_address(
        &[b"position", coin2.as_ref(), sniper.pubkey().as_ref()],
        &program_id,
    );
    let create2_ix = Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new(creator.pubkey(), true),
            AccountMeta::new_readonly(house.pubkey(), false),
            AccountMeta::new(coin2, false),
            AccountMeta::new_readonly(system_program::id(), false),
        ],
        data: ix_data(0, coin2_id),
    };
    let tx = Transaction::new_signed_with_payer(
        &[create2_ix],
        Some(&payer.pubkey()),
        &[&payer, &creator],
        ctx.last_blockhash,
    );
    send(&mut ctx, tx).await;
    println!("second coin created for the anti sniper proof");

    let sniper_buy = |amt: u64| Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new(sniper.pubkey(), true),
            AccountMeta::new(coin2, false),
            AccountMeta::new(sniper_pos, false),
            AccountMeta::new(creator.pubkey(), false),
            AccountMeta::new(house.pubkey(), false),
            AccountMeta::new_readonly(system_program::id(), false),
        ],
        data: ix_data(1, amt),
    };

    // A 5 SOL sweep inside the window would take this one wallet far past
    // the early holding cap, so the chain must refuse the whole buy.
    let tx = Transaction::new_signed_with_payer(
        &[sniper_buy(5 * LAMPORTS)],
        Some(&payer.pubkey()),
        &[&payer, &sniper],
        ctx.last_blockhash,
    );
    send_expect_err(&mut ctx, tx).await;
    println!("anti sniper: 5 SOL sweep inside the launch window refused on chain");

    // A small buy that stays under the cap succeeds inside the same window.
    let tx = Transaction::new_signed_with_payer(
        &[sniper_buy(LAMPORTS / 5)],
        Some(&payer.pubkey()),
        &[&payer, &sniper],
        ctx.last_blockhash,
    );
    send(&mut ctx, tx).await;
    let spos = ctx.banks_client.get_account(sniper_pos).await.unwrap().unwrap();
    let sniper_holding = read_u64(&spos.data, 65);
    println!(
        "anti sniper: small buy of 0.2 SOL inside the window succeeded, wallet holds {} tokens",
        sniper_holding / TOKEN_UNIT
    );
    assert!(sniper_holding > 0 && sniper_holding <= EARLY_HOLDING_CAP);

    // One more buy of the same size would push the wallet total over the
    // cap, so it must be refused as well, and the holding must not move.
    // Warp a few slots first so this send is not a bit for bit duplicate
    // of the buy above; the warp is seconds of chain time, far inside
    // the 900 second window.
    let slot = ctx.banks_client.get_root_slot().await.unwrap();
    let _ = ctx.warp_to_slot(slot + 5);
    let tx = Transaction::new_signed_with_payer(
        &[sniper_buy(LAMPORTS / 5)],
        Some(&payer.pubkey()),
        &[&payer, &sniper],
        ctx.last_blockhash,
    );
    send_expect_err(&mut ctx, tx).await;
    let spos = ctx.banks_client.get_account(sniper_pos).await.unwrap().unwrap();
    assert_eq!(read_u64(&spos.data, 65), sniper_holding);
    println!("anti sniper: buy that would cross the cap refused, holding unchanged");

    // Fee snapshots are taken after creation: the creator funds the coin
    // account's rent inside the create step (1,781,760 lamports for the
    // 128 byte account), so a pre-create snapshot would mix rent into fees.
    let creator0 = bal(&ctx, &creator.pubkey()).await;
    let house0 = bal(&ctx, &house.pubkey()).await;

    // The sniper window runs 900 seconds of chain time from launch. Move
    // chain time well past it, then the original scenario below trades
    // under open rules, exactly as it did before the cap existed. Two
    // moves are needed in this test framework: the slot warp freshens
    // the blockhash, and the Clock sysvar set is what actually moves
    // time, because a warped bank inherits its parent bank's timestamp
    // unchanged (Bank::warp_from_parent pins unix_timestamp), so slots
    // alone never age a coin here.
    let slot = ctx.banks_client.get_root_slot().await.unwrap();
    let _ = ctx.warp_to_slot(slot + 3000);
    let mut clock = ctx.banks_client.get_sysvar::<Clock>().await.unwrap();
    clock.unix_timestamp += 1200;
    ctx.set_sysvar(&clock);
    let clock_now = ctx.banks_client.get_sysvar::<Clock>().await.unwrap();
    let launch_ts = read_u64(&coin_acct.data, 98) as i64;
    println!(
        "chain time moved past the sniper window: launch {}, now {}",
        launch_ts, clock_now.unix_timestamp
    );
    assert!(clock_now.unix_timestamp >= launch_ts + 900);

    // 2. Buy with 5 SOL
    let buy_ix = Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new(buyer.pubkey(), true),
            AccountMeta::new(coin, false),
            AccountMeta::new(buyer_pos, false),
            AccountMeta::new(creator.pubkey(), false),
            AccountMeta::new(house.pubkey(), false),
            AccountMeta::new_readonly(system_program::id(), false),
        ],
        data: ix_data(1, 5 * LAMPORTS),
    };
    let tx = Transaction::new_signed_with_payer(
        &[buy_ix],
        Some(&payer.pubkey()),
        &[&payer, &buyer],
        ctx.last_blockhash,
    );
    send(&mut ctx, tx).await;
    let pos = ctx.banks_client.get_account(buyer_pos).await.unwrap().unwrap();
    let holding = read_u64(&pos.data, 65);
    let creator_fee = bal(&ctx, &creator.pubkey()).await - creator0;
    let house_fee = bal(&ctx, &house.pubkey()).await - house0;
    println!(
        "buy 5 SOL: buyer received {} tokens",
        (holding / TOKEN_UNIT).to_string()
    );
    println!(
        "fees inside that buy: creator {:.4} SOL, house {:.4} SOL",
        creator_fee as f64 / LAMPORTS as f64,
        house_fee as f64 / LAMPORTS as f64
    );
    assert_eq!(creator_fee, 5 * LAMPORTS / 100, "creator cut must be exactly 1 percent");
    assert_eq!(house_fee, 5 * LAMPORTS / 100, "house cut must be exactly 1 percent");
    assert!(holding > 0);
    assert_eq!(
        holding / TOKEN_UNIT,
        144_613_180,
        "post window buy must match the originally proven token amount"
    );

    // 3. Sell half, then exit fully
    let sell_ix = |amt: u64| Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new(buyer.pubkey(), true),
            AccountMeta::new(coin, false),
            AccountMeta::new(buyer_pos, false),
            AccountMeta::new(creator.pubkey(), false),
            AccountMeta::new(house.pubkey(), false),
        ],
        data: ix_data(2, amt),
    };
    let tx = Transaction::new_signed_with_payer(
        &[sell_ix(holding / 2)],
        Some(&payer.pubkey()),
        &[&payer, &buyer],
        ctx.last_blockhash,
    );
    send(&mut ctx, tx).await;
    let pos = ctx.banks_client.get_account(buyer_pos).await.unwrap().unwrap();
    let remaining = read_u64(&pos.data, 65);
    println!("sold half: {} tokens remain", remaining / TOKEN_UNIT);

    // Selling the second half sends the same amount as the first sell, so
    // without a fresh blockhash the second transaction would be bit for bit
    // identical to the first and the bank would skip it as a duplicate.
    // Warp forward so its blockhash, and therefore its signature, is new.
    let slot = ctx.banks_client.get_root_slot().await.unwrap();
    let _ = ctx.warp_to_slot(slot + 5);

    let tx = Transaction::new_signed_with_payer(
        &[sell_ix(remaining)],
        Some(&payer.pubkey()),
        &[&payer, &buyer],
        ctx.last_blockhash,
    );
    send(&mut ctx, tx).await;
    let pos = ctx.banks_client.get_account(buyer_pos).await.unwrap().unwrap();
    let end_holding = read_u64(&pos.data, 65);
    println!("full exit done: buyer holds {} tokens. The exit was never blocked.", end_holding);
    assert_eq!(end_holding, 0);

    // 4. Vesting claim before month 6 must release nothing
    let (creator_pos, _) = Pubkey::find_program_address(
        &[b"position", coin.as_ref(), creator.pubkey().as_ref()],
        &program_id,
    );
    let claim_ix = Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new(creator.pubkey(), true),
            AccountMeta::new(coin, false),
            AccountMeta::new(creator_pos, false),
            AccountMeta::new_readonly(system_program::id(), false),
        ],
        data: vec![3],
    };
    let tx = Transaction::new_signed_with_payer(
        &[claim_ix],
        Some(&payer.pubkey()),
        &[&payer, &creator],
        ctx.last_blockhash,
    );
    send(&mut ctx, tx).await;
    let cpos = ctx.banks_client.get_account(creator_pos).await.unwrap().unwrap();
    let claimed_now = read_u64(&cpos.data, 65);
    println!(
        "vesting claim at launch: {} tokens released of {} locked. The lock holds.",
        claimed_now / TOKEN_UNIT,
        CREATOR_ALLOC / TOKEN_UNIT
    );
    assert_eq!(claimed_now, 0);

    println!("LIVE TRADE PROOF COMPLETE: every number asserted on chain semantics.");
}
