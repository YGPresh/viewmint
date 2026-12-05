// Paced buffer writer for the ViewMint engine deploy.
// The public devnet RPC drops the CLI's rapid burst of write transactions
// (five deploy rounds landed zero bytes). This writer sends one chunk at a
// time, confirms it, and only then sends the next. It is resumable: chunks
// already matching the program file are skipped.
const fs = require('fs');
const path = require('path');
const {
  Connection, Keypair, PublicKey, SystemProgram, Transaction,
  TransactionInstruction,
} = require('@solana/web3.js');

const RPC = 'https://api.devnet.solana.com';
const LOADER = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');
const HERE = __dirname;
const ENGINE = path.join(HERE, '..', 'viewmint_engine.so');
const DEPLOYER_FILE = path.join(HERE, 'deployer.json');
const BUFFER_FILE = path.join(HERE, 'buffer-paced.json');
const HEADER = 37; // 4 type + 1 flag + 32 authority, verified against a CLI buffer
const CHUNK = 800;
const SLEEP_MS = 1100;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString(), ...a);

function loadKeypair(file) {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, 'utf8'))));
}

// HTTP-only send and confirm. The websocket endpoint for this RPC fails TLS
// from this machine, so confirmations are polled over plain HTTP instead.
async function sendHttp(conn, tx, signers) {
  const { blockhash } = await conn.getLatestBlockhash('confirmed');
  tx.recentBlockhash = blockhash;
  tx.feePayer = signers[0].publicKey;
  tx.sign(...signers);
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  const start = Date.now();
  while (Date.now() - start < 90000) {
    const st = await conn.getSignatureStatus(sig, { searchTransactionHistory: false });
    const s = st && st.value;
    if (s) {
      if (s.err) throw new Error('tx failed on chain: ' + JSON.stringify(s.err));
      if (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized') return sig;
    }
    await sleep(2000);
  }
  throw new Error('confirmation timeout for ' + sig);
}

async function main() {
  const program = fs.readFileSync(ENGINE);
  const deployer = loadKeypair(DEPLOYER_FILE);
  let buffer;
  if (fs.existsSync(BUFFER_FILE)) {
    buffer = loadKeypair(BUFFER_FILE);
    log('reusing saved buffer keypair', buffer.publicKey.toBase58());
  } else {
    buffer = Keypair.generate();
    fs.writeFileSync(BUFFER_FILE, JSON.stringify(Array.from(buffer.secretKey)));
    log('saved new buffer keypair', buffer.publicKey.toBase58());
  }
  const conn = new Connection(RPC, 'confirmed');
  log('deployer', deployer.publicKey.toBase58(), 'program bytes', program.length);

  let info = await conn.getAccountInfo(buffer.publicKey, 'confirmed');
  if (!info) {
    const space = HEADER + program.length;
    const lamports = await conn.getMinimumBalanceForRentExemption(space);
    const createIx = SystemProgram.createAccount({
      fromPubkey: deployer.publicKey,
      newAccountPubkey: buffer.publicKey,
      lamports,
      space,
      programId: LOADER,
    });
    await sendHttp(conn, new Transaction().add(createIx), [deployer, buffer]);
    log('buffer account created, space', space, 'lamports', lamports);
    // InitializeBuffer: instruction enum 0, accounts [buffer writable, authority signer]
    const initData = Buffer.alloc(4);
    initData.writeUInt32LE(0, 0);
    const initIx = new TransactionInstruction({
      programId: LOADER,
      keys: [
        { pubkey: buffer.publicKey, isSigner: false, isWritable: true },
        { pubkey: deployer.publicKey, isSigner: true, isWritable: false },
      ],
      data: initData,
    });
    await sendHttp(conn, new Transaction().add(initIx), [deployer]);
    log('buffer initialized');
    info = await conn.getAccountInfo(buffer.publicKey, 'confirmed');
  }
  let head = info.data.subarray(0, HEADER);
  let typeOk = head.readUInt32LE(0) === 1 && head[4] === 1 &&
    head.subarray(5, 37).equals(deployer.publicKey.toBuffer());
  if (!typeOk && head.readUInt32LE(0) === 0) {
    // Account was created but a previous run died before initializing it.
    const initData = Buffer.alloc(4);
    initData.writeUInt32LE(0, 0);
    const initIx = new TransactionInstruction({
      programId: LOADER,
      keys: [
        { pubkey: buffer.publicKey, isSigner: false, isWritable: true },
        { pubkey: deployer.publicKey, isSigner: true, isWritable: false },
      ],
      data: initData,
    });
    await sendHttp(conn, new Transaction().add(initIx), [deployer]);
    log('buffer initialized on resume');
    info = await conn.getAccountInfo(buffer.publicKey, 'confirmed');
    head = info.data.subarray(0, HEADER);
    typeOk = head.readUInt32LE(0) === 1 && head[4] === 1 &&
      head.subarray(5, 37).equals(deployer.publicKey.toBuffer());
  }
  if (!typeOk) {
    log('FATAL: buffer header mismatch, stopping. header:', head.toString('hex'));
    process.exit(1);
  }
  log('buffer header verified: type Buffer, authority = deployer');

  const chunks = Math.ceil(program.length / CHUNK);
  let written = 0, skipped = 0;
  for (let i = 0; i < chunks; i++) {
    const offset = i * CHUNK;
    const slice = program.subarray(offset, Math.min(offset + CHUNK, program.length));
    const current = await conn.getAccountInfo(buffer.publicKey, 'confirmed');
    const existing = current.data.subarray(HEADER + offset, HEADER + offset + slice.length);
    if (existing.equals(slice)) { skipped++; continue; }
    const data = Buffer.alloc(4 + 4 + 8 + slice.length);
    data.writeUInt32LE(1, 0); // Write variant
    data.writeUInt32LE(offset, 4);
    data.writeBigUInt64LE(BigInt(slice.length), 8);
    slice.copy(data, 16);
    const ix = new TransactionInstruction({
      programId: LOADER,
      keys: [
        { pubkey: buffer.publicKey, isSigner: false, isWritable: true },
        { pubkey: deployer.publicKey, isSigner: true, isWritable: false },
      ],
      data,
    });
    let done = false;
    for (let attempt = 1; attempt <= 6 && !done; attempt++) {
      try {
        await sendHttp(conn, new Transaction().add(ix), [deployer]);
        done = true;
      } catch (e) {
        log(`chunk ${i + 1}/${chunks} attempt ${attempt} failed: ${e.message.slice(0, 120)}`);
        await sleep(3000 * attempt);
        // the send may have landed despite the error; recheck before retrying
        const check = await conn.getAccountInfo(buffer.publicKey, 'confirmed');
        if (check.data.subarray(HEADER + offset, HEADER + offset + slice.length).equals(slice)) done = true;
      }
    }
    if (!done) { log(`FATAL: chunk ${i + 1}/${chunks} never landed, stopping`); process.exit(1); }
    written++;
    if (written % 10 === 0 || i === chunks - 1) log(`progress: ${written} written, ${skipped} skipped, chunk ${i + 1}/${chunks}`);
    await sleep(SLEEP_MS);
  }

  const finalInfo = await conn.getAccountInfo(buffer.publicKey, 'confirmed');
  const body = finalInfo.data.subarray(HEADER, HEADER + program.length);
  if (!body.equals(program)) { log('FATAL: final buffer does not match the program file'); process.exit(1); }
  log('BUFFER COMPLETE AND VERIFIED:', buffer.publicKey.toBase58(), 'bytes', program.length);
}

main().catch((e) => { log('FATAL', e); process.exit(1); });
