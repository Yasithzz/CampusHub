/**
 * A page header over a full photo, with a dark cinematic grade so the white text stays readable.
 * `image` is a URL; `focus` moves the crop (CSS object-position), e.g. "center 30%".
 */
export default function PhotoBanner({ image, focus, row = false, className = "", children }) {
  return (
    <header className={`page-banner has-photo${row ? " page-banner-row" : ""}${className ? ` ${className}` : ""}`}>
      <img className="bg-photo" src={image} alt="" style={focus ? { objectPosition: focus } : undefined} />
      {row ? children : <div className="page-banner-inner">{children}</div>}
    </header>
  );
}
