'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { registrationSchema } from '@carecrew/office';
import { getRuntime } from './runtime';

export type FormResult = 'saved' | 'expired' | 'guardian_needed' | 'invalid' | 'bad_file';

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
};

export async function submitRegistration(token: string, form: FormData): Promise<FormResult> {
  const { links } = await getRuntime();
  const parsed = registrationSchema.safeParse({
    name: text(form, 'name'),
    birthDate: text(form, 'birthDate'),
    insurer: text(form, 'insurer'),
    marketing: form.get('marketing') === 'on',
    guardianName: text(form, 'guardianName'),
    guardianAgrees: form.get('guardianAgrees') === 'on',
    language: form.get('language'),
  });
  if (!parsed.success) return 'invalid';
  const files = form.getAll('files').filter((file): file is File => file instanceof File && file.size > 0);
  try {
    return await links.submitRegistration(token, parsed.data, await Promise.all(files.map(async (file) => ({ name: file.name, content: new Uint8Array(await file.arrayBuffer()) }))));
  } catch {
    return files.length > 0 ? 'bad_file' : 'invalid';
  }
}

/** Card and bank details are never asked for here. A real payment service has its own page for them. */
export async function payBill(token: string): Promise<boolean> {
  const result = await (await getRuntime()).links.pay(token);
  if ('url' in result) redirect(result.url);
  revalidatePath('/', 'layout');
  return result.isPaid;
}
