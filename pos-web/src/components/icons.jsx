const base = {
  width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
};

function Svg({ children, size = 20 }) {
  return <svg {...base} width={size} height={size}>{children}</svg>;
}

export function BellIcon({ size }) {
  return <Svg size={size}>
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.7 21a2 2 0 0 1-3.4 0" />
  </Svg>;
}

export function TableIcon({ size }) {
  return <Svg size={size}>
    <rect x="3" y="6" width="18" height="12" rx="2.5" />
    <circle cx="7" cy="10" r="1" />
    <circle cx="17" cy="10" r="1" />
    <circle cx="7" cy="14" r="1" />
    <circle cx="17" cy="14" r="1" />
    <circle cx="12" cy="12" r="1" />
  </Svg>;
}

export function StopwatchIcon({ size }) {
  return <Svg size={size}>
    <circle cx="12" cy="13" r="8" />
    <path d="M12 9v4l2.5 1.5" />
    <path d="M9 2h6" />
    <path d="M12 2v3" />
  </Svg>;
}

export function CoinIcon({ size }) {
  return <Svg size={size}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M14.5 9.2c-.5-.6-1.4-1-2.5-1-1.6 0-2.8.8-2.8 1.9 0 1.1 1 1.6 2.8 1.9 1.9.3 2.9.9 2.9 2.1 0 1.2-1.3 2-3 2-1.2 0-2.2-.4-2.8-1.1" />
    <path d="M12 6.6v1.6M12 15.9v1.6" />
  </Svg>;
}

export function CalendarIcon({ size }) {
  return <Svg size={size}>
    <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
    <path d="M8 3v4M16 3v4M3.5 10h17" />
  </Svg>;
}

export function BoxIcon({ size }) {
  return <Svg size={size}>
    <path d="M21 8.5 12 3 3 8.5v7L12 21l9-5.5z" />
    <path d="m3 8.5 9 5.5 9-5.5M12 14v7" />
  </Svg>;
}

export function UserIcon({ size }) {
  return <Svg size={size}>
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
  </Svg>;
}

export function ShieldIcon({ size }) {
  return <Svg size={size}>
    <path d="M12 3 5 6v6c0 4.4 3 7.6 7 9 4-1.4 7-4.6 7-9V6z" />
    <path d="m9 12 2.2 2.2L15.5 10" />
  </Svg>;
}

export function AlertIcon({ size }) {
  return <Svg size={size}>
    <path d="M12 3.5 2.8 20h18.4z" />
    <path d="M12 9.5v4.5M12 17.2v.1" />
  </Svg>;
}

export function CloseIcon({ size }) {
  return <Svg size={size}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Svg>;
}

export function CheckIcon({ size }) {
  return <Svg size={size}><path d="m4.5 12.5 5 5 10-11" /></Svg>;
}

const ICONS = {
  mesa: TableIcon,
  tiempo: StopwatchIcon,
  pago: CoinIcon,
  reserva: CalendarIcon,
  inventario: BoxIcon,
  usuario: UserIcon,
  seguridad: ShieldIcon,
  sistema: BellIcon,
};

export function NotificationIcon({ tipo = 'sistema', size = 20 }) {
  const Component = ICONS[tipo] ?? BellIcon;
  return <Component size={size} />;
}
