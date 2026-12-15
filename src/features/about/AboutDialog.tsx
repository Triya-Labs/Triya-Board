import "./about.css";
import { useSyncExternalStore } from "react";
import { helpAddress } from "@/core/help";
import { Dialog } from "@/ui/Dialog";
import { isInstalled, isIpad } from "@/ui/device";
import { feedbackHref, openFeedback } from "@/ui/feedback";
import { Icon } from "@/ui/icons";
import { INSTALL_OFFER_EVENT, install, installOffer } from "@/ui/install";

/** Where the source code is published (PRD §8: open source, MIT). */
export const SOURCE_REPOSITORY_URL = "https://github.com/Triya-Labs/Triya-Board";

export interface AboutDialogProps {
  readonly onClose: () => void;
}

function subscribeToOffer(onChange: () => void): () => void {
  window.addEventListener(INSTALL_OFFER_EVENT, onChange);
  return () => window.removeEventListener(INSTALL_OFFER_EVENT, onChange);
}

/**
 * About Triya Board and a little help: the version, the licence, what happens to the user's
 * data, what the app does not promise (PRD principle 6), installing it, feedback (PRV-3) and
 * the source code.
 */
export function AboutDialog({ onClose }: AboutDialogProps) {
  const offer = useSyncExternalStore(subscribeToOffer, installOffer);
  const feedback = feedbackHref();
  const installed = isInstalled();

  return (
    <Dialog heading="About Triya Board" testId="about-dialog" onSubmit={onClose} onCancel={onClose}>
      <div className="tb-about">
        <div className="tb-about__brand">
          <img className="tb-about__mark" src="/icons/icon.svg" alt="" width="40" height="40" />
          <div>
            <p className="tb-about__tagline">
              Fast engineering whiteboards. Revisioned, offline, not to scale.
            </p>
            <p className="tb-dialog__hint" data-testid="about-version">
              Version {__APP_VERSION__} · MIT licence
            </p>
          </div>
        </div>

        <section aria-labelledby="tb-about-privacy">
          <h3 id="tb-about-privacy">
            <Icon name="lock" />
            Your data never leaves your device
          </h3>
          <p>
            Boards, revisions and their PDFs are kept in this browser on this device. Nothing is
            sent anywhere: there are no accounts, no cloud, no analytics and no tracking. Back up
            with the backup button, or by linking a folder on Chrome and Edge.
          </p>
        </section>

        <section aria-labelledby="tb-about-limits">
          <h3 id="tb-about-limits">
            <Icon name="info" />
            What it does not promise
          </h3>
          <p data-testid="about-limits">
            Triya Board gives your sketches discipline, not security. An issued revision is a record
            you keep, not a lock: anyone using this device can withdraw it or delete the board.
            There are no approval or signature features. Drawings are not to scale and nothing is
            measured.
          </p>
        </section>

        <section aria-labelledby="tb-about-help">
          <h3 id="tb-about-help">
            <Icon name="help" />
            Getting started
          </h3>
          <ul>
            <li>Sketch anywhere on the canvas. Everything is saved as you draw.</li>
            <li>“Add a sheet” in the menu marks what will print; the rest stays scratch space.</li>
            <li>“Issue revision” freezes the board and keeps its PDF; “Export PDF” saves it.</li>
            <li>The ? button at the bottom right lists the drawing tools and shortcuts.</li>
          </ul>
        </section>

        {installed ? null : offer ? (
          <section aria-labelledby="tb-about-install">
            <h3 id="tb-about-install">
              <Icon name="download" />
              Install
            </h3>
            <p>Installed, Triya Board opens from its own icon and works without a connection.</p>
            <button
              type="button"
              className="tb-button"
              data-testid="about-install"
              onClick={() => void install()}
            >
              Install Triya Board
            </button>
          </section>
        ) : isIpad() ? (
          <section aria-labelledby="tb-about-install">
            <h3 id="tb-about-install">
              <Icon name="download" />
              Install
            </h3>
            <p data-testid="about-install-ipad">
              In Safari, tap the Share button, then “Add to Home Screen”. Safari can clear the
              storage of websites that are not installed; an installed app keeps it.
            </p>
          </section>
        ) : null}
      </div>

      <div className="tb-dialog__actions tb-about__actions">
        <a
          className="tb-button"
          data-testid="about-source"
          href={SOURCE_REPOSITORY_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          Source code
        </a>
        <a
          className="tb-button"
          data-testid="about-help"
          href={helpAddress()}
          target="_blank"
          rel="noopener"
        >
          Help
        </a>
        {feedback === null ? null : (
          <button
            type="button"
            className="tb-button"
            data-testid="about-feedback"
            onClick={() => openFeedback(feedback)}
          >
            Report bugs
          </button>
        )}
        <button type="submit" className="tb-button tb-button--primary" data-testid="about-close">
          Close
        </button>
      </div>
    </Dialog>
  );
}
