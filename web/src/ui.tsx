// Façade de compatibilité : les imports `from './ui'` continuent de fonctionner.
export {
  fmtDate,
  fmtDateTime,
  STATUS,
  ROLES,
  Badge,
  Alert,
  ErrorBox,
  Loading,
  Empty,
  Pager,
  PageHead,
} from './ui/display';

export { Field, Check } from './ui/form';

export { Modal, Toaster, toast, dismissToast, dismissAllToasts } from './ui/overlay';
export type { ToastKind } from './ui/overlay';

export { useAsync, useToast, useFocusFirstError } from './ui/hooks';

export { Logo } from './logo';