#!/bin/sh
# Start van de webapp in de container: database bijwerken en Next.js starten.
# Op Render vult dit de adressen aan die Render zelf kent, zodat je ze niet met de hand moet invullen.
set -e
if [ -z "$BETTER_AUTH_URL" ] && [ -n "$RENDER_EXTERNAL_URL" ]; then
  export BETTER_AUTH_URL="$RENDER_EXTERNAL_URL"
fi
# Gratis rekendienst op Render: een web service met de naam die Render doorgeeft, op <naam>.onrender.com.
if [ -z "$SOLVER_URL" ] && [ -n "$SOLVER_RENDER_HOST" ]; then
  export SOLVER_URL="https://$SOLVER_RENDER_HOST.onrender.com"
fi
if [ -z "$SOLVER_URL" ] && [ -n "$SOLVER_HOSTPORT" ]; then
  export SOLVER_URL="http://$SOLVER_HOSTPORT"
fi
npm run db:migrate
exec npm start
