import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "dev-only-change-me")
DEBUG = os.environ.get("DJANGO_DEBUG", "1") == "1"
ALLOWED_HOSTS = ["*"]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.contenttypes",
    "django.contrib.auth",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "lessons",
    "vocal_synth",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
]

ROOT_URLCONF = "config.urls"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    }
]
WSGI_APPLICATION = "config.wsgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("POSTGRES_DB", "carnatic"),
        "USER": os.environ.get("POSTGRES_USER", "carnatic"),
        "PASSWORD": os.environ.get("POSTGRES_PASSWORD", "carnatic"),
        "HOST": os.environ.get("POSTGRES_HOST", "db"),
        "PORT": os.environ.get("POSTGRES_PORT", "5432"),
    }
}

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
STATIC_URL = "/static/"
MEDIA_URL = "/media/"
MEDIA_ROOT = os.environ.get("DJANGO_MEDIA_ROOT", str(BASE_DIR / "media"))
MEDIA_STORAGE_BACKEND = os.environ.get("MEDIA_STORAGE_BACKEND", "local").strip().lower()
if MEDIA_STORAGE_BACKEND == "azure":
    azure_connection_string = os.environ.get(
        "AZURE_STORAGE_CONNECTION_STRING", ""
    ).strip()
    azure_account_name = os.environ.get("AZURE_ACCOUNT_NAME", "").strip()
    azure_account_key = os.environ.get("AZURE_ACCOUNT_KEY", "").strip()
    azure_container = (
        os.environ.get("AZURE_STORAGE_CONTAINER")
        or os.environ.get("AZURE_CONTAINER", "")
    ).strip()
    missing_azure_settings = []
    if not azure_connection_string:
        missing_azure_settings.extend(
            name
            for name, value in (
                ("AZURE_ACCOUNT_NAME", azure_account_name),
                ("AZURE_ACCOUNT_KEY", azure_account_key),
            )
            if not value
        )
    if not azure_container:
        missing_azure_settings.append("AZURE_STORAGE_CONTAINER")
    if missing_azure_settings:
        raise ImproperlyConfigured(
            "Azure media storage requires: " + ", ".join(missing_azure_settings)
        )
    azure_options = {
        "azure_container": azure_container,
        "expiration_secs": 3600,
    }
    if azure_connection_string:
        azure_options["connection_string"] = azure_connection_string
    else:
        azure_options["account_name"] = azure_account_name
        azure_options["account_key"] = azure_account_key
    STORAGES = {
        "default": {
            "BACKEND": "storages.backends.azure_storage.AzureStorage",
            "OPTIONS": azure_options,
        },
        "staticfiles": {
            "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage",
        },
    }
elif MEDIA_STORAGE_BACKEND != "local":
    raise ImproperlyConfigured(
        "MEDIA_STORAGE_BACKEND must be either 'local' or 'azure'."
    )
AUTHENTICATION_BACKENDS = [
    "lessons.authentication_backend.EmailAuthenticationBackend",
    "django.contrib.auth.backends.ModelBackend",
]
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = os.environ.get(
    "SESSION_COOKIE_SECURE",
    "0" if DEBUG else "1",
) == "1"
CSRF_COOKIE_SECURE = os.environ.get(
    "CSRF_COOKIE_SECURE",
    "0" if DEBUG else "1",
) == "1"
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
CSRF_FAILURE_VIEW = "lessons.authentication.csrf_failure"
FRONTEND_BASE_URL = os.environ.get("FRONTEND_BASE_URL", "http://localhost:5174")
CSRF_TRUSTED_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.environ.get(
        "CSRF_TRUSTED_ORIGINS",
        "http://localhost:5174,http://127.0.0.1:5174",
    ).split(",")
    if origin.strip()
]
EMAIL_BACKEND = os.environ.get(
    "EMAIL_BACKEND",
    "django.core.mail.backends.console.EmailBackend"
    if DEBUG
    else "django.core.mail.backends.smtp.EmailBackend",
)
EMAIL_HOST = os.environ.get("EMAIL_HOST", "")
EMAIL_PORT = int(os.environ.get("EMAIL_PORT", "587"))
EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = os.environ.get("EMAIL_USE_TLS", "1") == "1"
EMAIL_USE_SSL = os.environ.get("EMAIL_USE_SSL", "0") == "1"
DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "BMK Sunaadam <noreply@sunaadam.balamukundam.com>")

# --- Celery & Vocal Synthesis ---
CELERY_BROKER_URL = os.environ.get("CELERY_BROKER_URL", "redis://redis:6379/0")
CELERY_RESULT_BACKEND = os.environ.get("CELERY_RESULT_BACKEND", CELERY_BROKER_URL)
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TASK_SERIALIZER = "json"
CELERY_RESULT_SERIALIZER = "json"
CELERY_TIMEZONE = TIME_ZONE

_default_vocal_models_dir = (
    BASE_DIR / "models_weights"
    if (BASE_DIR / "models_weights").exists()
    else BASE_DIR.parent / "models_weights"
)
VOCAL_MODELS_DIR = Path(os.environ.get("VOCAL_MODELS_DIR", str(_default_vocal_models_dir)))
