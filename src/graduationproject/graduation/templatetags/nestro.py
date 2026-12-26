"""Data every page needs about the logged-in user (used by nestro_config.html)."""
from django import template

from graduation import account_pages, designer_workspace

register = template.Library()


@register.simple_tag(takes_context=True)
def nestro_state(context):
    """Role, cart and number of new consultation updates."""
    request = context.get('request')
    state = account_pages.site_state(getattr(request, 'user', None))
    if state['role'] == 'designer':
        state['messagesCount'] = designer_workspace.updates_count(request)      # the number on the bell
    return state


@register.simple_tag(takes_context=True)
def nestro_account(context):
    """Everything the account pages show, or None for visitors."""
    user = getattr(context.get('request'), 'user', None)
    return account_pages.account_data(user) if user is not None and user.is_authenticated else None
