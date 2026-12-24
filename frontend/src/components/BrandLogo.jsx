import logoSrc from "../img/logo.jpg";

export default function BrandLogo({ className = "", size = 32 }) {
  return (
    <img
      src={logoSrc}
      alt="Crypto Signals — ML Signal Validator"
      className={`brand-logo ${className}`}
      width={size}
      height={size}
      style={{ display: "block", width: size, height: size }}
    />
  );
}
