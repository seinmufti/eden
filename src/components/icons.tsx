const line = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

type Props = { className?: string };

export const MicIcon = ({ className, off = false }: Props & { off?: boolean }) => (
  <svg {...line} className={className}>
    <rect x="9" y="2" width="6" height="12" rx="3" />
    <path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v4" />
    {off && <path d="M3 3l18 18" />}
  </svg>
);

export const GearIcon = ({ className }: Props) => (
  <svg {...line} className={className}>
    <path d="M12.220 2h-.440a2 2 0 0 0-2 2v.180a2 2 0 0 1-1 1.730l-.430.250a2 2 0 0 1-2 0l-.150-.080a2 2 0 0 0-2.730.730l-.220.380a2 2 0 0 0 .730 2.730l.150.100a2 2 0 0 1 1 1.720v.510a2 2 0 0 1-1 1.740l-.150.090a2 2 0 0 0-.730 2.730l.220.380a2 2 0 0 0 2.730.730l.150-.080a2 2 0 0 1 2 0l.430.250a2 2 0 0 1 1 1.730V20a2 2 0 0 0 2 2h.440a2 2 0 0 0 2-2v-.180a2 2 0 0 1 1-1.730l.430-.250a2 2 0 0 1 2 0l.150.080a2 2 0 0 0 2.730-.730l.220-.390a2 2 0 0 0-.730-2.730l-.150-.080a2 2 0 0 1-1-1.740v-.500a2 2 0 0 1 1-1.740l.150-.090a2 2 0 0 0 .730-2.730l-.220-.380a2 2 0 0 0-2.730-.730l-.150.080a2 2 0 0 1-2 0l-.430-.250a2 2 0 0 1-1-1.730V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

export const HangUpIcon = ({ className }: Props) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12 9c-1.600 0-3.150.250-4.600.720v3.100c0 .390-.230.740-.560.900-.980.490-1.870 1.120-2.660 1.850-.180.180-.430.280-.700.280-.280 0-.530-.110-.710-.290L.290 13.080c-.180-.170-.290-.420-.290-.700 0-.280.110-.530.290-.710C3.340 8.780 7.460 7 12 7s8.660 1.780 11.710 4.670c.180.180.290.430.290.710 0 .280-.110.530-.290.710l-2.480 2.480c-.180.180-.430.290-.710.290-.270 0-.520-.110-.700-.280-.790-.740-1.690-1.360-2.670-1.850-.330-.160-.560-.500-.560-.900v-3.100C15.150 9.250 13.600 9 12 9z" />
  </svg>
);

export const InstagramIcon = ({ className }: Props) => (
  <svg {...line} className={className}>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <path d="M17 7h.01" />
  </svg>
);

export const FeedbackIcon = ({ className }: Props) => (
  <svg {...line} className={className}>
    <path d="M21 11.500a8.500 8.500 0 0 1-12.300 7.600L3 21l1.900-5.700A8.500 8.500 0 1 1 21 11.500ZM8.500 11.500h.01M12.500 11.500h.01M16.500 11.500h.01" />
  </svg>
);

export const SpeakerIcon = ({ className }: Props) => (
  <svg {...line} className={className}>
    <path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor" />
    <path d="M15.500 8.500a5 5 0 0 1 0 7M18.500 5.500a9 9 0 0 1 0 13" />
  </svg>
);

export const EyeIcon = ({ className, off = false }: Props & { off?: boolean }) => (
  <svg {...line} className={className}>
    <path d="M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7-10-7-10-7z" />
    <circle cx="12" cy="12" r="3" />
    {off && <path d="M3 3l18 18" />}
  </svg>
);

export const SmileIcon = ({ className }: Props) => (
  <svg {...line} className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="M8 14s1.500 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
  </svg>
);

export const ReplyIcon = ({ className }: Props) => (
  <svg {...line} className={className}>
    <path d="M9 17l-5-5 5-5M4 12h10a6 6 0 0 1 6 6v1" />
  </svg>
);

export const HeartIcon = ({ className, filled = false }: Props & { filled?: boolean }) => (
  <svg {...line} fill={filled ? "currentColor" : "none"} className={className}>
    <path d="M20.840 4.610a5.500 5.500 0 0 0-7.780 0L12 5.670l-1.060-1.060a5.500 5.500 0 0 0-7.780 7.780L12 21.230l8.840-8.840a5.500 5.500 0 0 0 0-7.780z" />
  </svg>
);
