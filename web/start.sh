#!/bin/sh
# Start van de webapp in de container: database bijwerken en Next.js starten.
# Op Render vult dit de adressen aan die Render zelf kent, zodat je ze niet met de hand moet invullen.
set -e
if [ -z "$BETTER_AUTH_URL" ] && [ -n "$RENDER_EXTERNAL_URL" ]; then
  export BETTER_AUTH_URL="$RENDER_EXTERNAL_URL"
fi
if [ -z "$SOLVER_URL" ] && [ -n "$SOLVER_HOSTPORT" ]; then
  export SOLVER_URL="http://$SOLVER_HOSTPORT"
fi
npm run db:migrate
exec npm start
