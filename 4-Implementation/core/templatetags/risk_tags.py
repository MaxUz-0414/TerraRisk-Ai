"""Template filters that turn a risk score / level into labels and Tailwind classes."""
from django import template

from analysis.models import risk_level

register = template.Library()

LEVEL_LABELS = {"low": "Low Risk", "medium": "Moderate Risk", "high": "High Risk"}

PILL = {
    "low": "bg-emerald-500 text-white",
    "medium": "bg-amber-500 text-white",
    "high": "bg-red-500 text-white",
}
TEXT = {"low": "text-emerald-400", "medium": "text-amber-400", "high": "text-red-400"}
CARD = {
    "low": "border-emerald-500/40 bg-emerald-500/10",
    "medium": "border-amber-500/40 bg-amber-500/10",
    "high": "border-orange-500/50 bg-orange-500/10",
}


@register.filter
def risk_label(score):
    return LEVEL_LABELS[risk_level(int(score))]


@register.filter
def risk_pill(score):
    return PILL[risk_level(int(score))]


@register.filter
def level_text(level):
    return TEXT.get(level, "text-slate-300")


@register.filter
def level_card(level):
    return CARD.get(level, "border-white/10 bg-white/5")


@register.filter
def flag(code):
    """'UZ' -> flag emoji (blank when unknown)."""
    from core.dashboard import flag as make_flag

    return make_flag(code)


@register.filter
def get_item(mapping, key):
    return mapping.get(key) if hasattr(mapping, "get") else None
