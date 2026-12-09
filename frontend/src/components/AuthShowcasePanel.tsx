import React, { useState } from 'react';

interface AuthShowcasePanelProps {
  src?: string;
  alt?: string;
}

export const AuthShowcasePanel: React.FC<AuthShowcasePanelProps> = ({
  src = '/login-showcase.webp',
  alt = 'Chryspar POS',
}) => {
  const [zoomOrigin, setZoomOrigin] = useState('50% 50%');

  return (
    <div
      className="relative hidden bg-[#F5F5F5] lg:flex lg:items-center lg:justify-center border-l border-[#E5E7EB] p-6 overflow-hidden group cursor-zoom-in"
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        setZoomOrigin(`${x.toFixed(1)}% ${y.toFixed(1)}%`);
      }}
      onMouseLeave={() => setZoomOrigin('50% 50%')}
    >
      <img
        src={src}
        alt={alt}
        style={{ transformOrigin: zoomOrigin }}
        className="max-h-[92vh] max-w-full w-auto h-auto object-contain transform-gpu will-change-transform transition-transform duration-300 ease-out group-hover:scale-[1.85]"
      />
    </div>
  );
};
