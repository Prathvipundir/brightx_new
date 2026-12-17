import Image from 'next/image';
import type { ReactNode } from 'react';
import { MapPin, PackageCheck, Zap } from 'lucide-react';

export function AuthFrame({
  image,
  quote,
  children,
}: {
  image: string;
  quote: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-[calc(100vh-112px)] lg:grid-cols-2">
      <div className="bg-sand relative hidden overflow-hidden lg:block">
        <Image
          src={image}
          alt=""
          fill
          priority
          sizes="50vw"
          className="animate-[scale-in_2s_var(--ease-premium)_both] object-cover"
        />
        <div className="from-forest-dark/75 via-forest-dark/10 absolute inset-0 bg-gradient-to-t to-transparent" />
        <div className="text-ivory absolute inset-x-0 bottom-0 p-12 xl:p-16">
          <p className="font-display max-w-md text-4xl leading-tight">{quote}</p>
          <ul className="border-ivory/25 text-ivory/80 mt-10 grid max-w-lg grid-cols-3 gap-6 border-t pt-6 text-xs">
            <li className="flex flex-col gap-2">
              <Zap className="size-5" strokeWidth={1.25} /> Faster checkout
            </li>
            <li className="flex flex-col gap-2">
              <PackageCheck className="size-5" strokeWidth={1.25} /> Track every order
            </li>
            <li className="flex flex-col gap-2">
              <MapPin className="size-5" strokeWidth={1.25} /> Saved addresses
            </li>
          </ul>
        </div>
      </div>
      <div className="flex items-center justify-center px-5 py-14 sm:px-10">
        <div className="animate-fade-up w-full max-w-md">{children}</div>
      </div>
    </div>
  );
}
