import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import SkeletonReaction from "../../components/SkeletonReaction";
import { openSendLink, type LinkResult, type SendLinkTarget } from "../../api/kioskLink";
import ScanQr from "../scanqr/ScanQr";
import KioskLink from "./KioskLink";
import LinkMessage from "./LinkMessage";

// /l/:token — a personal link from a vendor's send. A survey or QR code opens
// the same page as a scan; a kiosk opens on the person's phone.
const OpenLink = ({ token }: { token: string }) => {
  const [result, setResult] = useState<LinkResult<SendLinkTarget> | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void openSendLink(token).then((r) => {
      if (!cancelled) setResult(r);
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const retry = useCallback(async () => {
    setBusy(true);
    setResult(await openSendLink(token));
    setBusy(false);
  }, [token]);

  if (!result) return <SkeletonReaction />;
  if (result.status !== "ok")
    return <LinkMessage reason={result.status} busy={busy} onRetry={() => void retry()} />;
  if (result.data.kind === "kiosk") return <KioskLink token={token} />;
  return <ScanQr slug={result.data.slug} sendToken={result.data.send_token} />;
};

const SendLink = () => {
  const { token = "" } = useParams<{ token: string }>();
  return <OpenLink key={token} token={token} />;
};

export default SendLink;
