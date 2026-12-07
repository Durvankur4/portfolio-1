document.addEventListener('DOMContentLoaded', () => {
  const themeToggle = document.querySelector('#theme-toggle');
  const syncTheme = () => {
    const isLight = document.documentElement.dataset.theme === 'light';
    themeToggle.setAttribute('aria-checked', String(isLight));
    themeToggle.title = `Switch to ${isLight ? 'dark' : 'light'} mode`;
    document.querySelector('meta[name="theme-color"]').content = isLight ? '#f7f5f0' : '#111110';
  };
  syncTheme();
  themeToggle.addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('portfolio-theme', theme);
    } catch (_) {
      // Switching still works for this page when browser storage is blocked.
    }
    syncTheme();
  });

  const content = window.PORTFOLIO_CONTENT || { projects: [] };
  const socials = (window.PORTFOLIO_SOCIALS || []).filter(({ url }) => url);
  const profileLinks = document.querySelector('#profile-links');
  const projectGrid = document.querySelector('#project-grid');
  const email = socials.find(({ url }) => url.startsWith('mailto:'))?.url.replace('mailto:', '') || 'durvankurchavan9@gmail.com';

  const profileLinkOrder = ['GitHub', 'LinkedIn', 'Resume', 'YouTube', 'Substack', 'X'];
  const profileLinksByLabel = new Map([
    ...socials.map(social => [social.label, social]),
    ['Resume', { label: 'Resume', url: 'assets/Durvankur_Resume.pdf' }]
  ]);

  profileLinks.innerHTML = profileLinkOrder.map(label => {
    const social = profileLinksByLabel.get(label);
    if (!social) return '';
    const displayLabel = label === 'Substack' ? 'Substacks' : label;
    return `<a href="${social.url}"${social.url.startsWith('mailto:') ? '' : ' target="_blank" rel="noreferrer"'}>${displayLabel} ↗</a>`;
  }).join('');

  const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  projectGrid.innerHTML = (content.projects || []).map(project => {
    const href = project.link || '';
    const action = project.linkLabel || (project.download ? 'View PDF' : /^https?:\/\/(?:www\.)?github\.com(?:\/|$)/i.test(href) ? 'GitHub' : 'View project');
    const projectLink = href && href !== '#'
      ? `<a href="${escapeHtml(href)}"${project.download ? ' download' : ' target="_blank" rel="noreferrer"'}>${escapeHtml(action)} ↗</a>`
      : '';
    const tags = (project.tags || []).map(escapeHtml).join(' · ');
    return `<article class="project-card">
      <div class="project-card-header">
        <h3>${escapeHtml(project.title)}</h3>
        ${projectLink}
      </div>
      <p>${escapeHtml(project.description || '')}</p>
      <p class="tags">${tags}</p>
    </article>`;
  }).join('');

  document.querySelector('#message-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = form.get('name').trim();
    const organization = form.get('organization').trim();
    const message = form.get('message').trim();
    const subject = encodeURIComponent(`Portfolio enquiry${name ? ` from ${name}` : ''}`);
    const body = encodeURIComponent([organization && `Organization: ${organization}`, message].filter(Boolean).join('\n\n'));
    window.location.href = `mailto:${email}?subject=${subject}&body=${body}`;
  });

  fetch('/.netlify/functions/visit-counter', { method: 'POST' })
    .then(response => response.ok ? response.json() : Promise.reject())
    .then(({ count }) => {
      document.querySelectorAll('[data-visitor-count]').forEach(counter => {
        counter.textContent = Number(count).toLocaleString();
      });
    })
    .catch(() => {
      document.querySelectorAll('[data-visitor-count]').forEach(counter => {
        counter.textContent = '—';
        counter.setAttribute('aria-label', 'Visit count unavailable');
        counter.title = 'Visit count unavailable';
      });
    });
});
