'use client';

import { brand } from '@carecrew/config/brand';
import './globals.css';

/** Shown when nothing works, for example while the database is down. It uses no settings and no translations, because those could be the problem. */
export default function AppError() {
  return (
    <html lang="en">
      <body>
        <title>{brand.name}</title>
        <main className="mx-auto max-w-xl px-4 py-16 text-center">
          <h1 className="text-2xl font-semibold">{brand.name} is not available right now</h1>
          <p className="mt-2">Please try again in a few minutes. In an emergency, call 112.</p>
          <p lang="hi" className="mt-6">
            {brand.name} अभी उपलब्ध नहीं है। कुछ मिनट बाद फिर कोशिश करें। आपातकाल में 112 पर कॉल करें।
          </p>
          <button type="button" className="button-primary mt-8" onClick={() => window.location.reload()}>
            Try again / फिर कोशिश करें
          </button>
        </main>
      </body>
    </html>
  );
}
