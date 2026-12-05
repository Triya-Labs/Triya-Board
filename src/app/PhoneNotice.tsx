import "./PhoneNotice.css";

/**
 * Shown instead of the app on phone-sized viewports. Phones are not a target and there is no
 * phone layout (PRD §2).
 */
export function PhoneNotice() {
  return (
    <div className="tb-phone-notice" role="alertdialog" aria-labelledby="tb-phone-notice-title">
      <img className="tb-phone-notice__icon" src="/icons/icon.svg" alt="" width="72" height="72" />
      <h1 id="tb-phone-notice-title">Triya Board needs a bigger screen</h1>
      <p>
        Triya Board is made for desktops, laptops and tablets. Please open it on one of those, or
        make this window larger.
      </p>
    </div>
  );
}
