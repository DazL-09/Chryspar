import React, { useEffect, useRef } from 'react';

export const GrainLoadingScreen: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scale = 0.5;
    let width = 0;
    let height = 0;
    let rafId = 0;
    let lastTime = 0;
    const fps = 24;
    const interval = 1000 / fps;

    const resize = () => {
      width = canvas.width = Math.max(1, Math.ceil(window.innerWidth * scale));
      height = canvas.height = Math.max(1, Math.ceil(window.innerHeight * scale));
    };

    window.addEventListener('resize', resize);
    resize();

    const renderGrain = (timestamp: number) => {
      rafId = requestAnimationFrame(renderGrain);
      if (timestamp - lastTime < interval) return;
      lastTime = timestamp;

      const imgData = ctx.createImageData(width, height);
      const buffer = new Uint32Array(imgData.data.buffer);
      const len = buffer.length;

      for (let i = 0; i < len; i++) {
        const isLineJitter = i % width === 0 && Math.random() < 0.15;
        const shade = isLineJitter
          ? Math.floor(Math.random() * 120)
          : Math.floor(Math.random() * 255);

        buffer[i] = (255 << 24) | (shade << 16) | (shade << 8) | shade;
      }

      ctx.putImageData(imgData, 0, 0);
    };

    rafId = requestAnimationFrame(renderGrain);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#f6f5f3] grid place-items-center">
      <canvas
        ref={canvasRef}
        className="fixed inset-0 w-screen h-screen pointer-events-none z-50 opacity-[0.055]"
      />
      <main className="relative z-10 flex flex-col items-center gap-2 text-center select-none">
        <h1 className="text-3xl font-bold tracking-tight text-[#18181B]">Chryspar</h1>
        <p className="text-xs font-medium text-[#71717A] tracking-wide">Memuat ruang kerja...</p>
      </main>
    </div>
  );
};
