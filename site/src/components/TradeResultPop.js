"use client";

// The trade result pop up: when a wallet trip lands back on
// a trade panel and the panel settles the sign result, the
// answer must not hide in a status line the trader can
// scroll past (Bami's ruling, 2026-12-04, the moment the
// first Safari road trade landed: there should be a pop up
// that confirms it is done). A centred card over a dimmed
// page, one plain sentence, the transaction in short, and
// one button. It stays until tapped: the trader confirms
// with his own eyes that he saw it.

export default function TradeResultPop({ result, onClose }) {
  if (!result) return null;
  const ok = result.ok !== false;
  const signature = typeof result.signature === "string" ? result.signature : "";
  const shortSig =
    signature.length > 16
      ? `${signature.slice(0, 8)}…${signature.slice(-8)}`
      : signature;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ok ? "Trade sent" : "Trade not sent"}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 120,
        background: "rgba(3, 6, 10, 0.74)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "#0b1118",
          border: "1px solid rgba(255,255,255,0.12)",
          borderRadius: "20px",
          padding: "28px 22px 22px",
          maxWidth: "340px",
          width: "100%",
          textAlign: "center",
          boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div
          aria-hidden="true"
          style={{
            width: "58px",
            height: "58px",
            margin: "0 auto 14px",
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "28px",
            fontWeight: 800,
            color: ok ? "#04120b" : "#ffffff",
            background: ok ? "#2ee06f" : "#b3372f",
          }}
        >
          {ok ? "✓" : "!"}
        </div>
        <p
          style={{
            margin: "0 0 8px",
            fontSize: "20px",
            fontWeight: 800,
            color: "#f2f6f3",
          }}
        >
          {ok ? `${result.verb || "Trade"} sent` : "Not sent"}
        </p>
        <p
          style={{
            margin: "0 0 6px",
            fontSize: "14.5px",
            lineHeight: 1.55,
            color: "rgba(232, 240, 235, 0.82)",
          }}
        >
          {ok
            ? "Your trade is on the chain and your balance on this page has been refreshed."
            : result.message ||
              "The signed trade could not be sent. Nothing was charged. Open the trade and try again."}
        </p>
        {ok && shortSig ? (
          <p
            style={{
              margin: "0 0 4px",
              fontSize: "12.5px",
              color: "rgba(232, 240, 235, 0.55)",
              wordBreak: "break-all",
            }}
          >
            Transaction {shortSig}
          </p>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          style={{
            marginTop: "16px",
            width: "100%",
            padding: "13px 16px",
            borderRadius: "12px",
            border: "none",
            background: "#2ee06f",
            color: "#04120b",
            fontSize: "16px",
            fontWeight: 800,
            cursor: "pointer",
          }}
        >
          Done
        </button>
      </div>
    </div>
  );
}
