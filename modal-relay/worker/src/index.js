// Front door for modal-relay: front.js checks the caller against the allowlist, rate-limits, and
// forwards /jobs* to one Cloudflare Container running ../server/server.py, which runs the Modal
// CLI with the caller's own token. The relay stores no Modal credential, only its hash.
import { Container, getContainer } from '@cloudflare/containers';
import { handle } from './front.js';

export class Relay extends Container {
  defaultPort = 8080;
  sleepAfter = '15m';

  // The library stops the container when no request has been in flight for `sleepAfter`. A job
  // whose caller disconnected (or that was started without streaming) is not a request, so ask
  // the server before stopping.
  async onActivityExpired() {
    if (!this.ctx.container?.running) return;
    try {
      const r = await this.containerFetch(new Request('http://container/status'), this.defaultPort);
      const { running } = await r.json();
      if (running > 0) { this.renewActivityTimeout(); return; }
    } catch (e) {
      console.error('status check failed; stopping', String(e));
    }
    await this.stop();
  }
}

export default {
  fetch: (request, env) => handle(request, env, () => getContainer(env.RELAY)),
};
