#!/bin/sh
set -e

if [ -z "${RUN_MIGRATIONS:-}" ]; then
  if [ "${1:-}" = "celery" ]; then
    RUN_MIGRATIONS="0"
  else
    RUN_MIGRATIONS="1"
  fi
fi

if [ -z "${RUN_SEED:-}" ]; then
  if [ "${1:-}" = "celery" ]; then
    RUN_SEED="0"
  else
    RUN_SEED="1"
  fi
fi

if [ "$RUN_MIGRATIONS" = "1" ]; then
  echo "Applying database migrations..."
  python manage.py migrate --noinput
fi

if [ "$RUN_SEED" = "1" ]; then
  echo "Seeding initial lessons and users..."
  python manage.py seed_lessons
  python manage.py seed_users
fi

exec "$@"
