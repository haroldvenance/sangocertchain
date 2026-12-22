// Façade de compatibilité : les imports `from './ui'` continuent de fonctionner.
export {
  fmtDate,
  fmtDateTime,
  STATUS,
  STATUS_KIND,
  ROLES,
  Badge,
  Alert,
  ErrorBox,
  Loading,
  Empty,
  Pager,
  PageHead,
  StatCard,
  Avatar,
  initials,
  Stepper,
  Donut,
  AreaChart,
} from './ui/display';
export type { Tone } from './ui/display';
export { Icon } from './ui/icons';
export type { IconName } from './ui/icons';

export { Field, Check } from './ui/form';

export { Modal, Toaster, toast, dismissToast, dismissAllToasts } from './ui/overlay';
export type { ToastKind } from './ui/overlay';

export { useAsync, useToast, useFocusFirstError } from './ui/hooks';

export { Logo, LogoBrand } from './components/logo';