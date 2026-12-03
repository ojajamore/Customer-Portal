import dayjs from 'dayjs';

export const formatDateTime = (value?: string | null): string => {
  if (!value) return '—';
  const date = dayjs(value);
  return date.isValid() ? date.format('DD MMM YYYY, HH:mm') : value;
};
