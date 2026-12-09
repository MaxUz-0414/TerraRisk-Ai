from django.conf import settings


def site(request):
    """Makes SITE.email, SITE.instagram ... available in every template (footer, support page)."""
    return {
        "TAILWIND_CDN": settings.TAILWIND_CDN,
        "SITE": {
            "email": settings.SUPPORT_EMAIL,
            "instagram": settings.INSTAGRAM_URL,
            "twitter": settings.TWITTER_URL,
            "github": settings.GITHUB_URL,
        }
    }
