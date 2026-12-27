interface BannerProps {
  message: string;
  onDismiss?: () => void;
}

export function Banner({ message, onDismiss }: BannerProps) {
  return (
    <div className="banner" role="alert">
      <p>{message}</p>
      {onDismiss ? (
        <button type="button" className="ghost" onClick={onDismiss}>
          Dismiss
        </button>
      ) : null}
    </div>
  );
}
