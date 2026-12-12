'use client';
import { useRouter } from 'next/navigation';

export default function DatePicker({ value }: { value: string }) {
  const router = useRouter();
  return (
    <input
      type="date"
      data-testid="report-date"
      defaultValue={value}
      onChange={(e) => e.target.value && router.push(`/report?date=${e.target.value}`)}
    />
  );
}
