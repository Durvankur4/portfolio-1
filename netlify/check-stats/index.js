// Test the new production deployment without adding visits or logging the report.
exports.onSuccess = async ({ utils }) => {
  const { CONTEXT, SITE_NAME, DEPLOY_ID, DEPLOY_URL, PORTFOLIO_STATS_PASSWORD: password } = process.env;
  if (CONTEXT !== 'production' || SITE_NAME !== 'portfolio-0405') return;

  const finish = summary => {
    console.log(summary);
    utils.status.show({ title: 'Private stats', summary });
  };
  if (!password || password.length < 16 || password.length > 256) {
    return finish('Stats check skipped. Check the production password and its build scope.');
  }
  // Never pass a credential to a preview, another project, or a redirect target.
  if (!/^[a-f0-9]{24}$/.test(DEPLOY_ID) ||
      DEPLOY_URL !== 'https://' + DEPLOY_ID + '--portfolio-0405.netlify.app') {
    return finish('Stats check skipped. Unrecognized deploy URL.');
  }

  let status;
  for (const delay of [0, 1500, 4000]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    try {
      const response = await fetch(DEPLOY_URL + '/stats', {
        method: 'POST', headers: { Origin: DEPLOY_URL }, body: new URLSearchParams({ password }),
        redirect: 'error', signal: AbortSignal.timeout(8000)
      });
      status = response.status;
      const html = await response.text();
      if (status === 200 && response.headers.get('cache-control')?.includes('no-store') &&
          html.includes('Unique visitors') && html.includes('Profile visits (all time)') && [1, 7, 30].every(n => html.includes('id="p' + n + '"'))) {
        return finish('Stats passed. Production login, private storage and all three reports responded.');
      }
      if (status === 401 || status === 403) break;
    } catch {
      status = undefined;
    }
  }
  finish('Stats check failed. ' + (status ? 'HTTP ' + status : 'No response from the deployment.'));
};
