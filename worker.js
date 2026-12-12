// The site is static files, served without running this. Only requests that match no file get here, and
// they get the normal 404 page. The daily update is started by GitHub (.github/workflows/update.yml).
export default {
  fetch: (request, env) => env.ASSETS.fetch(request),
};
