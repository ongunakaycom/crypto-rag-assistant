import { useEffect, useRef } from 'react';

// Low-opacity cryptographic "matrix rain" backdrop. Purely decorative:
// kept at very low opacity so it never harms readability.
const GLYPHS = '01ABCDEF#$%&*+=<>[]{}|/\\:;ABCDEF0123456789';

export default function MatrixRain() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    let raf;
    let columns = [];
    let fontSize = 14;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      fontSize = window.innerWidth < 640 ? 11 : 14;
      const count = Math.ceil(canvas.width / (fontSize * 1.4));
      columns = Array.from({ length: count }, () =>
        Math.floor((Math.random() * canvas.height) / fontSize)
      );
    };

    const draw = () => {
      // fade the previous frame instead of clearing — creates the trail
      // Match --void (#050b14) so the canvas hue never snaps when content mounts.
      ctx.fillStyle = 'rgba(5, 11, 20, 0.09)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = `${fontSize}px 'JetBrains Mono', monospace`;
      ctx.fillStyle = 'rgba(0, 255, 102, 0.045)'; // 0.03–0.04 band

      columns.forEach((y, i) => {
        const glyph = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        ctx.fillText(glyph, i * fontSize * 1.4, y * fontSize);
        columns[i] = y * fontSize > canvas.height && Math.random() > 0.975 ? 0 : y + 1;
      });

      raf = requestAnimationFrame(() => setTimeout(draw, 55));
    };

    resize();
    draw();
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: 0,
        pointerEvents: 'none',
      }}
    />
  );
}
