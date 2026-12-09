import React from 'react';

export const GrainLoadingScreen: React.FC = () => {
  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#FEFEFE] grid place-items-center">
      <main className="relative z-10 flex flex-col items-center justify-center px-6 select-none">
        <img
          src="/loadingScreen.gif"
          alt="Chryspar loading"
          className="w-64 sm:w-80 md:w-96 h-auto object-contain pointer-events-none"
          draggable={false}
        />
      </main>

      <div
        role="progressbar"
        aria-label="Loading workspace"
        className="fixed bottom-0 left-0 right-0 h-1 bg-[#E4E4E7]/70 overflow-hidden z-50"
      >
        <div className="h-full w-1/3 bg-[#18181B] rounded-full chryspar-loading-bar" />
      </div>
    </div>
  );
};
