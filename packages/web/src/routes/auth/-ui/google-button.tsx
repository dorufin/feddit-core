import googleG from './google-g.png?url&no-inline';

/**
 * Google's sign-in button, drawn to Google's branding guidelines rather than as a Mux variant: Google's
 * own colours, the pill, and its unchanged G (`google-g.png`, Google's g-logo.png). A submit button: the
 * page around it supplies the form that posts. `large` fills its column at 40px; `medium` is Google's
 * 32px size, as wide as its label, for a settings row (`.gsi-button`, auth.css).
 */
export function GoogleButton({ label, size = 'large' }: { label: string; size?: 'large' | 'medium' }) {
  return (
    <button type="submit" className={size === 'medium' ? 'gsi-button gsi-button--medium' : 'gsi-button'}>
      <img className="gsi-button__g" src={googleG} alt="" width={20} height={20} />
      <span className="gsi-button__label">{label}</span>
    </button>
  );
}
