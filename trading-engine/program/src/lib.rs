//! ViewMint trading engine, Solana program v1 (devnet stage).
//! Mirrors trading-engine/sim.py exactly: virtual reserve bonding curve,
//! 2 percent fee inside every trade split 1 percent creator and 1 percent
//! house, creator allocation locked and vesting, graduation at the real
//! SOL threshold. Token balances are program ledger positions in this
//! stage; the SPL mint integration and the public pool migration at
//! graduation are the next stage and are marked where they land.
//! All money is integer lamports; all tokens are integer base units.

use solana_program::{
    account_info::{next_account_info, AccountInfo},
    clock::Clock,
    entrypoint,
    entrypoint::ProgramResult,
    msg,
    program::{invoke, invoke_signed},
    program_error::ProgramError,
    pubkey::Pubkey,
    rent::Rent,
    system_instruction,
    sysvar::Sysvar,
};

// ---- Parameters, locked in trading-engine-spec-v1.md ----
pub const LAMPORTS: u64 = 1_000_000_000;
pub const TOKEN_UNIT: u64 = 1_000_000;
pub const TOTAL_SUPPLY: u64 = 1_000_000_000 * TOKEN_UNIT;
pub const CREATOR_ALLOC: u64 = TOTAL_SUPPLY * 10 / 100;
pub const CURVE_TOKENS: u64 = TOTAL_SUPPLY * 80 / 100;
pub const VIRTUAL_SOL_0: u64 = 30 * LAMPORTS;
pub const VIRTUAL_TOKENS_0: u64 = CURVE_TOKENS + 230_000_000 * TOKEN_UNIT;
pub const GRADUATION_SOL: u64 = 85 * LAMPORTS;
pub const FEE_BPS: u64 = 200;
pub const CREATOR_FEE_BPS: u64 = 100;
pub const MONTH_SECS: i64 = 30 * 24 * 60 * 60;
pub const SNIPER_WINDOW_SECS: i64 = 900;
pub const EARLY_HOLDING_CAP: u64 = 10_000_000 * TOKEN_UNIT;

pub const COIN_SPACE: usize = 128;
pub const POSITION_SPACE: usize = 80;

// Coin account byte layout (fixed):
// 0 init u8 | 1..33 creator | 33..65 house | 65..73 v_sol | 73..81 v_tok
// 81..89 real_sol | 89..97 tokens_sold | 97 graduated u8 | 98..106 launch_ts
// 106..114 creator_claimed
// Position layout: 0 init u8 | 1..33 owner | 33..65 coin | 65..73 balance

fn get_u64(data: &[u8], at: usize) -> u64 {
    u64::from_le_bytes(data[at..at + 8].try_into().unwrap())
}
fn put_u64(data: &mut [u8], at: usize, v: u64) {
    data[at..at + 8].copy_from_slice(&v.to_le_bytes());
}
fn get_i64(data: &[u8], at: usize) -> i64 {
    i64::from_le_bytes(data[at..at + 8].try_into().unwrap())
}
fn put_i64(data: &mut [u8], at: usize, v: i64) {
    data[at..at + 8].copy_from_slice(&v.to_le_bytes());
}
fn get_key(data: &[u8], at: usize) -> Pubkey {
    Pubkey::new_from_array(data[at..at + 32].try_into().unwrap())
}
fn put_key(data: &mut [u8], at: usize, k: &Pubkey) {
    data[at..at + 32].copy_from_slice(k.as_ref());
}

entrypoint!(process_instruction);

pub fn process_instruction(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    input: &[u8],
) -> ProgramResult {
    if input.is_empty() {
        return Err(ProgramError::InvalidInstructionData);
    }
    match input[0] {
        0 => create_coin(program_id, accounts, &input[1..]),
        1 => buy(program_id, accounts, &input[1..]),
        2 => sell(program_id, accounts, &input[1..]),
        3 => claim_vested(program_id, accounts),
        _ => Err(ProgramError::InvalidInstructionData),
    }
}

fn ensure_position<'a>(
    program_id: &Pubkey,
    payer: &AccountInfo<'a>,
    position: &AccountInfo<'a>,
    system_program: &AccountInfo<'a>,
    owner: &Pubkey,
    coin: &Pubkey,
) -> ProgramResult {
    if position.data_len() == 0 {
        let (expected, bump) = Pubkey::find_program_address(
            &[b"position", coin.as_ref(), owner.as_ref()],
            program_id,
        );
        if expected != *position.key {
            return Err(ProgramError::InvalidSeeds);
        }
        let rent = Rent::get()?;
        let lamports = rent.minimum_balance(POSITION_SPACE);
        invoke_signed(
            &system_instruction::create_account(
                payer.key,
                position.key,
                lamports,
                POSITION_SPACE as u64,
                program_id,
            ),
            &[payer.clone(), position.clone(), system_program.clone()],
            &[&[b"position", coin.as_ref(), owner.as_ref(), &[bump]]],
        )?;
        let mut data = position.try_borrow_mut_data()?;
        data[0] = 1;
        put_key(&mut data, 1, owner);
        put_key(&mut data, 33, coin);
        put_u64(&mut data, 65, 0);
    }
    Ok(())
}

fn position_balance(position: &AccountInfo) -> u64 {
    let data = position.data.borrow();
    if data.len() < POSITION_SPACE || data[0] == 0 {
        return 0;
    }
    get_u64(&data, 65)
}

fn set_position_balance(position: &AccountInfo, v: u64) {
    let mut data = position.try_borrow_mut_data().unwrap();
    put_u64(&mut data, 65, v);
}

fn create_coin(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let it = &mut accounts.iter();
    let creator = next_account_info(it)?;
    let house = next_account_info(it)?;
    let coin = next_account_info(it)?;
    let system_program = next_account_info(it)?;
    if !creator.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if data.len() < 8 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let coin_id = u64::from_le_bytes(data[0..8].try_into().unwrap());
    let (expected, bump) = Pubkey::find_program_address(
        &[b"coin", creator.key.as_ref(), &coin_id.to_le_bytes()],
        program_id,
    );
    if expected != *coin.key {
        return Err(ProgramError::InvalidSeeds);
    }
    let rent = Rent::get()?;
    let lamports = rent.minimum_balance(COIN_SPACE);
    invoke_signed(
        &system_instruction::create_account(
            creator.key,
            coin.key,
            lamports,
            COIN_SPACE as u64,
            program_id,
        ),
        &[creator.clone(), coin.clone(), system_program.clone()],
        &[&[b"coin", creator.key.as_ref(), &coin_id.to_le_bytes(), &[bump]]],
    )?;
    let clock = Clock::get()?;
    let mut d = coin.try_borrow_mut_data()?;
    d[0] = 1;
    put_key(&mut d, 1, creator.key);
    put_key(&mut d, 33, house.key);
    put_u64(&mut d, 65, VIRTUAL_SOL_0);
    put_u64(&mut d, 73, VIRTUAL_TOKENS_0);
    put_u64(&mut d, 81, 0);
    put_u64(&mut d, 89, 0);
    d[97] = 0;
    put_i64(&mut d, 98, clock.unix_timestamp);
    put_u64(&mut d, 106, 0);
    msg!("ViewMint coin created");
    Ok(())
}

fn load_coin(coin: &AccountInfo, program_id: &Pubkey) -> Result<(), ProgramError> {
    if coin.owner != program_id {
        return Err(ProgramError::IncorrectProgramId);
    }
    let d = coin.data.borrow();
    if d.len() < COIN_SPACE || d[0] == 0 {
        return Err(ProgramError::UninitializedAccount);
    }
    Ok(())
}

fn buy(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let it = &mut accounts.iter();
    let buyer = next_account_info(it)?;
    let coin = next_account_info(it)?;
    let position = next_account_info(it)?;
    let creator_acct = next_account_info(it)?;
    let house_acct = next_account_info(it)?;
    let system_program = next_account_info(it)?;
    if !buyer.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if data.len() < 8 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let sol_in = u64::from_le_bytes(data[0..8].try_into().unwrap());
    if sol_in == 0 {
        return Err(ProgramError::InvalidInstructionData);
    }
    load_coin(coin, program_id)?;
    ensure_position(program_id, buyer, position, system_program, buyer.key, coin.key)?;

    let (v_sol, v_tok, real_sol, tokens_sold, graduated, creator_key, house_key, launch_ts) = {
        let d = coin.data.borrow();
        (
            get_u64(&d, 65),
            get_u64(&d, 73),
            get_u64(&d, 81),
            get_u64(&d, 89),
            d[97],
            get_key(&d, 1),
            get_key(&d, 33),
            get_i64(&d, 98),
        )
    };
    if graduated != 0 {
        msg!("curve closed: coin has graduated");
        return Err(ProgramError::InvalidAccountData);
    }
    if creator_key != *creator_acct.key || house_key != *house_acct.key {
        return Err(ProgramError::InvalidAccountData);
    }

    let fee = sol_in * FEE_BPS / 10_000;
    let creator_cut = sol_in * CREATOR_FEE_BPS / 10_000;
    let house_cut = fee - creator_cut;
    let net = sol_in - fee;

    let k = (v_sol as u128) * (v_tok as u128);
    let new_v_sol = v_sol + net;
    let new_v_tok = (k / new_v_sol as u128) as u64;
    let tokens_out = v_tok.checked_sub(new_v_tok).ok_or(ProgramError::ArithmeticOverflow)?;
    if tokens_out == 0 || tokens_sold + tokens_out > CURVE_TOKENS {
        return Err(ProgramError::InvalidInstructionData);
    }

    // Anti sniper rule: inside the first SNIPER_WINDOW_SECS after launch,
    // no single wallet may end a buy holding more than EARLY_HOLDING_CAP.
    // The whole buy is rejected before any money moves, so a bot cannot
    // sweep the early supply and dump it on later fans. Sells never capped.
    let clock = Clock::get()?;
    if clock.unix_timestamp < launch_ts + SNIPER_WINDOW_SECS {
        let held = position_balance(position);
        if held + tokens_out > EARLY_HOLDING_CAP {
            msg!(
                "anti sniper: buy rejected, wallet would pass the early holding cap inside the launch window"
            );
            return Err(ProgramError::InvalidInstructionData);
        }
    }

    // Money moves first: net into the coin vault, fees straight to wallets.
    invoke(
        &system_instruction::transfer(buyer.key, coin.key, net),
        &[buyer.clone(), coin.clone(), system_program.clone()],
    )?;
    if creator_cut > 0 {
        invoke(
            &system_instruction::transfer(buyer.key, creator_acct.key, creator_cut),
            &[buyer.clone(), creator_acct.clone(), system_program.clone()],
        )?;
    }
    if house_cut > 0 {
        invoke(
            &system_instruction::transfer(buyer.key, house_acct.key, house_cut),
            &[buyer.clone(), house_acct.clone(), system_program.clone()],
        )?;
    }

    let new_real = real_sol + net;
    {
        let mut d = coin.try_borrow_mut_data()?;
        put_u64(&mut d, 65, new_v_sol);
        put_u64(&mut d, 73, new_v_tok);
        put_u64(&mut d, 81, new_real);
        put_u64(&mut d, 89, tokens_sold + tokens_out);
        if new_real >= GRADUATION_SOL {
            d[97] = 1;
            msg!("coin graduated: pool migration is the next build stage");
        }
    }
    let bal = position_balance(position);
    set_position_balance(position, bal + tokens_out);
    msg!("buy: {} lamports in, {} base units out", sol_in, tokens_out);
    Ok(())
}

fn sell(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let it = &mut accounts.iter();
    let seller = next_account_info(it)?;
    let coin = next_account_info(it)?;
    let position = next_account_info(it)?;
    let creator_acct = next_account_info(it)?;
    let house_acct = next_account_info(it)?;
    if !seller.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if data.len() < 8 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let tokens_in = u64::from_le_bytes(data[0..8].try_into().unwrap());
    if tokens_in == 0 {
        return Err(ProgramError::InvalidInstructionData);
    }
    load_coin(coin, program_id)?;
    let bal = position_balance(position);
    if bal < tokens_in {
        return Err(ProgramError::InsufficientFunds);
    }

    let (v_sol, v_tok, real_sol, tokens_sold, graduated, creator_key, house_key) = {
        let d = coin.data.borrow();
        (
            get_u64(&d, 65),
            get_u64(&d, 73),
            get_u64(&d, 81),
            get_u64(&d, 89),
            d[97],
            get_key(&d, 1),
            get_key(&d, 33),
        )
    };
    if graduated != 0 {
        msg!("curve closed: coin has graduated");
        return Err(ProgramError::InvalidAccountData);
    }
    if creator_key != *creator_acct.key || house_key != *house_acct.key {
        return Err(ProgramError::InvalidAccountData);
    }

    let k = (v_sol as u128) * (v_tok as u128);
    let new_v_tok = v_tok + tokens_in;
    let curve_new_v_sol = (k / new_v_tok as u128) as u64;
    let curve_gross = v_sol
        .checked_sub(curve_new_v_sol)
        .ok_or(ProgramError::ArithmeticOverflow)?;
    // A sell can never pay out more than the vault truly holds. Integer
    // rounding on the curve can promise a few lamports more than the real
    // pot on a full exit; the last seller settles against the pot itself,
    // so a full exit is never blocked by dust.
    let rent_min = Rent::get()?.minimum_balance(COIN_SPACE);
    let available = coin.lamports().saturating_sub(rent_min).min(real_sol);
    let gross = curve_gross.min(available);
    if gross == 0 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let new_v_sol = v_sol - gross;
    let fee = gross * FEE_BPS / 10_000;
    let creator_cut = gross * CREATOR_FEE_BPS / 10_000;
    let house_cut = fee - creator_cut;
    let net = gross - fee;

    // The coin account is program owned, so payouts are direct lamport moves.
    {
        let mut coin_lamports = coin.try_borrow_mut_lamports()?;
        if **coin_lamports < rent_min + gross {
            return Err(ProgramError::InsufficientFunds);
        }
        **coin_lamports -= gross;
    }
    **seller.try_borrow_mut_lamports()? += net;
    **creator_acct.try_borrow_mut_lamports()? += creator_cut;
    **house_acct.try_borrow_mut_lamports()? += house_cut;

    {
        let mut d = coin.try_borrow_mut_data()?;
        put_u64(&mut d, 65, new_v_sol);
        put_u64(&mut d, 73, new_v_tok);
        put_u64(&mut d, 81, real_sol - gross);
        put_u64(&mut d, 89, tokens_sold - tokens_in);
    }
    set_position_balance(position, bal - tokens_in);
    msg!("sell: {} base units in, {} lamports out", tokens_in, net);
    Ok(())
}

pub fn unlocked_amount(launch_ts: i64, now_ts: i64) -> u64 {
    let months = ((now_ts - launch_ts) / MONTH_SECS) as u64;
    if months < 6 {
        return 0;
    }
    let steps = core::cmp::min(months - 6 + 1, 12);
    CREATOR_ALLOC * steps / 12
}

fn claim_vested(program_id: &Pubkey, accounts: &[AccountInfo]) -> ProgramResult {
    let it = &mut accounts.iter();
    let creator = next_account_info(it)?;
    let coin = next_account_info(it)?;
    let position = next_account_info(it)?;
    let system_program = next_account_info(it)?;
    if !creator.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    load_coin(coin, program_id)?;
    ensure_position(program_id, creator, position, system_program, creator.key, coin.key)?;
    let (creator_key, launch_ts, claimed) = {
        let d = coin.data.borrow();
        (get_key(&d, 1), get_i64(&d, 98), get_u64(&d, 106))
    };
    if creator_key != *creator.key {
        return Err(ProgramError::InvalidAccountData);
    }
    let clock = Clock::get()?;
    let unlocked = unlocked_amount(launch_ts, clock.unix_timestamp);
    let claimable = unlocked.saturating_sub(claimed);
    if claimable == 0 {
        msg!("nothing vested yet");
        return Ok(());
    }
    {
        let mut d = coin.try_borrow_mut_data()?;
        put_u64(&mut d, 106, claimed + claimable);
    }
    let bal = position_balance(position);
    set_position_balance(position, bal + claimable);
    msg!("vesting claim: {} base units", claimable);
    Ok(())
}
