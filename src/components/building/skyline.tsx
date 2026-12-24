/** Roofs in the distance. Wide screens show more of them instead of stretching them. */
const roofs =
  "M0 150V96h70V62h30v-9h14v9h52v40h54V44h38v-8h10v8h62v58h80V70h64v32h90V56h20v-9h14v9h50v46h120V82h90V52h70v50h110V66h28v-8h12v8h52v36h70V40h104v62h76V74h60v76z";
const image = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1396 150"><path fill="#5f8ba4" d="${roofs}"/></svg>`)}")`;

export function Skyline({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-bottom bg-repeat-x ${className}`} style={{ backgroundImage: image, backgroundSize: "auto 100%" }} />;
}
