import { Connection, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { hashTimeline } from "../engine/hash";
import { TakebayProject } from "../engine/types";

export const DEVNET_RPC = "https://api.devnet.solana.com";
export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

interface WalletProvider {
  publicKey?: { toBase58(): string; toBytes(): Uint8Array };
  isConnected?: boolean;
  connect(): Promise<{ publicKey: { toBase58(): string } }>;
  signAndSendTransaction(tx: Transaction): Promise<{ signature: string }>;
}

function getInjectedWallet(): WalletProvider | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { solana?: WalletProvider; solflare?: WalletProvider };
  return w.solana ?? w.solflare ?? null;
}

export interface SealResult {
  signature: string;
  sha256: string;
  wallet: string;
  explorerUrl: string;
}

export async function sealTimelineWithWallet(project: TakebayProject): Promise<SealResult> {
  const wallet = getInjectedWallet();
  if (!wallet) {
    throw new Error("No Solana wallet extension found. Install Phantom or Solflare to sign a Devnet Memo.");
  }
  const connected = await wallet.connect();
  const payer = new PublicKey(connected.publicKey.toBase58());
  const sha256 = await hashTimeline(project);
  const seq = project.sequences.find((s) => s.id === project.activeSequenceId) ?? project.sequences[0];

  const memoPayload = JSON.stringify({
    app: "takebay",
    room: project.id,
    rev: project.revision,
    clips: seq.clips.length,
    sha256,
  });

  const conn = new Connection(DEVNET_RPC, "confirmed");
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: payer, recentBlockhash: blockhash });
  tx.add(
    new TransactionInstruction({
      keys: [{ pubkey: payer, isSigner: true, isWritable: true }],
      programId: MEMO_PROGRAM_ID,
      data: Buffer.from(memoPayload, "utf8"),
    }),
  );

  const sent = await wallet.signAndSendTransaction(tx);
  const explorerUrl = `https://explorer.solana.com/tx/${sent.signature}?cluster=devnet`;
  return {
    signature: sent.signature,
    sha256,
    wallet: payer.toBase58(),
    explorerUrl,
  };
}

export interface VerifyResult {
  valid: boolean;
  signature: string;
  memoText?: string;
  parsed?: { app?: string; room?: string; rev?: number; clips?: number; sha256?: string };
  slot?: number;
  matchesExpectedHash?: boolean;
  error?: string;
}

export async function verifySolanaSeal(signature: string, expectedSha256?: string): Promise<VerifyResult> {
  const clean = signature.trim();
  if (clean.length < 32) {
    return { valid: false, signature: clean, error: "Signature is too short. Paste a valid Solana Devnet transaction signature." };
  }
  try {
    const conn = new Connection(DEVNET_RPC, "confirmed");
    const tx = await conn.getParsedTransaction(clean, { maxSupportedTransactionVersion: 0 });
    if (!tx) {
      return { valid: false, signature: clean, error: "Transaction not found on Solana Devnet." };
    }
    const instructions = tx.transaction.message.instructions;
    let memoText = "";
    for (const ix of instructions) {
      const pid = "programId" in ix ? ix.programId.toBase58() : "";
      if (pid === MEMO_PROGRAM_ID.toBase58() || ("program" in ix && ix.program === "spl-memo")) {
        if ("parsed" in ix && typeof ix.parsed === "string") {
          memoText = ix.parsed;
        }
      }
    }
    if (!memoText && tx.meta?.logMessages) {
      const logLine = tx.meta.logMessages.find((l) => l.includes("Program log: Memo"));
      if (logLine) memoText = logLine.replace(/^.*Memo \(len \d+\):\s*"?/, "").replace(/"$/, "");
    }

    let parsed: VerifyResult["parsed"];
    try {
      parsed = JSON.parse(memoText);
    } catch {
      parsed = undefined;
    }

    const matchesExpectedHash = expectedSha256 ? parsed?.sha256 === expectedSha256 : undefined;
    return {
      valid: Boolean(memoText),
      signature: clean,
      memoText,
      parsed,
      slot: tx.slot,
      matchesExpectedHash,
    };
  } catch (err) {
    return {
      valid: false,
      signature: clean,
      error: err instanceof Error ? err.message : "Failed to query Solana Devnet RPC.",
    };
  }
}
