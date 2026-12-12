import SubmitForm from '@/components/SubmitForm';
import Forbidden from '@/components/Forbidden';
import { pageUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function SubmitPage() {
  const { forbidden } = await pageUser('/submit');
  if (forbidden) return <Forbidden />;
  return (
    <>
      <h1>ส่งงาน</h1>
      <SubmitForm />
    </>
  );
}
