/** Loaded into the app under test. Calls to WhatsApp go to the test instead of the internet. */
import process from 'node:process';

const real = globalThis.fetch;
globalThis.fetch = (input, init) => real(String(input).replace('https://graph.facebook.com', process.env.FAKE_WHATSAPP_URL), init);
