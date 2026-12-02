import Image from "next/image";
import mark from "../../public/logo-nova.png";
import primaryMark from "../../public/marca/linha-de-jogo-cabecalho-v4.png";

export function BrandMark({ compact = false, primary = false }: { compact?: boolean; primary?: boolean }) {
  if (primary) return (
    <svg className="brand-wordmark" viewBox="0 0 2200 360" aria-hidden="true">
      <svg width="300" height="360" viewBox="870 0 300 360" overflow="hidden">
        <image href={primaryMark.src} width="2200" height="360" />
      </svg>
      <text x="316" y="278" letterSpacing="-4">LINHA DE JOGO</text>
    </svg>
  );
  const image = (
    <Image
      src={mark}
      width={2179}
      height={464}
      alt=""
      className={compact ? "brand-mark-compact" : "brand-mark-lockup"}
      sizes={compact ? "48px" : "(max-width: 767px) calc(100vw - 2rem), 13.5rem"}
    />
  );
  if (!compact) return image;
  return <span className="brand-mark-frame" aria-hidden="true">{image}</span>;
}
