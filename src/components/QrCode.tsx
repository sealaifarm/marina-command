import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Download, ExternalLink, Printer } from "lucide-react";
import { useStore } from "../data/store";

export function customerPageUrl(code: string, personal?: string) {
  return `${window.location.origin}/m/${code}${personal ? `?c=${personal}` : ""}`;
}

/** QR code for the customer page, with copy, download and print. */
export function QrPanel({ url, title, subtitle, fileName }: { url: string; title: string; subtitle: string; fileName: string }) {
  const { toast } = useStore();
  const [img, setImg] = useState("");
  useEffect(() => {
    QRCode.toDataURL(url, { width: 720, margin: 1, color: { dark: "#1B1B1B", light: "#FFFFFF" } }).then(setImg);
  }, [url]);

  const download = () => {
    const a = document.createElement("a");
    a.href = img;
    a.download = `${fileName}.png`;
    a.click();
  };

  const print = () => {
    const w = window.open("", "_blank", "width=720,height=900");
    if (!w) return;
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    w.document.write(`<!doctype html><html><head><title>${esc(title)}</title>
      <style>
        body{font-family:Montserrat,Helvetica,Arial,sans-serif;text-align:center;color:#1B1B1B;margin:0;padding:48px 32px}
        h1{font-size:34px;margin:0 0 6px} h2{font-size:22px;font-weight:600;color:#555;margin:0 0 28px}
        img{width:380px;height:380px} .steps{font-size:22px;line-height:1.6;margin-top:24px}
        .url{font-size:13px;color:#888;margin-top:28px;word-break:break-all}
      </style></head><body>
      <h1>${esc(title)}</h1><h2>${esc(subtitle)}</h2>
      <img src="${img}" alt="QR code" />
      <div class="steps"><b>Point your phone camera here</b><br/>Report a problem · Tell us you're going out</div>
      <div class="url">${esc(url)}</div>
      <script>window.onload=function(){window.print()}<\/script>
      </body></html>`);
    w.document.close();
  };

  return (
    <div className="qr-panel">
      <div className="qr-img">{img && <img src={img} alt="QR code" />}</div>
      <div className="qr-side">
        <div className="field">
          <label>Link</label>
          <div className="qr-link">
            <input className="input" readOnly value={url} onFocus={(e) => e.target.select()} />
            <button className="icon-btn" aria-label="Copy link" onClick={() => { void navigator.clipboard.writeText(url); toast("Link copied"); }}><Copy /></button>
          </div>
        </div>
        <div className="qr-actions">
          <button className="btn primary" onClick={print} disabled={!img}><Printer />Print</button>
          <button className="btn" onClick={download} disabled={!img}><Download />Download</button>
          <a className="btn ghost" href={url} target="_blank" rel="noreferrer"><ExternalLink />Open page</a>
        </div>
      </div>
    </div>
  );
}
