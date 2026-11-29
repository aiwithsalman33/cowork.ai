import { notFound } from 'next/navigation';
import { UiShowcase } from './showcase';

/** Component gallery. Only available in development. */
export default function DevUiPage() {
  if (process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_DEV_UI !== '1') notFound();
  return <UiShowcase />;
}
