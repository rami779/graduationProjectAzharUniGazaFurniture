import hashlib
from dataclasses import dataclass
from datetime import date
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


class CardError(Exception):
    """The card details are not acceptable. The message is safe to show to the customer."""


@dataclass(frozen=True, repr=False)
class CardDetails:
    number: str
    holder: str
    expiry_month: int
    expiry_year: int
    cvv: str

    def __repr__(self):
        return '<CardDetails hidden>'     
    

@dataclass(frozen=True)
class ProviderResult:
    status: str             
    transaction_id: str
    event_id: str
    failure_reason: str = ''


class PaymentProvider:
    name = ''

    def charge(self, amount_minor, currency, card, idempotency_key):
        raise NotImplementedError

    def validate_card(self, card):
        raise NotImplementedError


def luhn_valid(number):
    total = 0
    for index, char in enumerate(reversed(number)):
        digit = int(char)
        if index % 2 == 1:
            digit *= 2
            if digit > 9:
                digit -= 9
        total += digit
    return total % 10 == 0


class FakeProvider(PaymentProvider):
    """
    A simulated gateway for development and demos. No money moves, and it keeps nothing
    about the card. The outcome depends on the last four digits of the card number:
        ...0002  declined
        ...9995  insufficient funds
        anything else that passes the format checks  approved
    """
    name = 'fake'

    def validate_card(self, card):
        number = ''.join(ch for ch in card.number if ch not in ' -')
        if not number.isdigit() or not 13 <= len(number) <= 19 or not luhn_valid(number):
            raise CardError('Card number is invalid.')
        if not card.holder or not card.holder.strip():
            raise CardError('Please enter the name on the card.')
        if not 1 <= card.expiry_month <= 12:
            raise CardError('Expiry month is invalid.')
        year = card.expiry_year + 2000 if card.expiry_year < 100 else card.expiry_year
        today = date.today()
        if (year, card.expiry_month) < (today.year, today.month):
            raise CardError('Your card has expired.')
        if not card.cvv.isdigit() or len(card.cvv) not in (3, 4):
            raise CardError('Security code is invalid.')
        return number

    def charge(self, amount_minor, currency, card, idempotency_key):
        number = self.validate_card(card)
        if amount_minor <= 0:
            raise CardError('Invalid amount.')


        transaction_id = 'fake_txn_' + hashlib.sha256(idempotency_key.encode()).hexdigest()[:20]

        failure = ''
        if number.endswith('0002'):
            failure = 'Your card was declined.'
        elif number.endswith('9995'):
            failure = 'Your card has insufficient funds.'

        status = 'failed' if failure else 'succeeded'
        event_id = 'fake_evt_' + hashlib.sha256(f'{transaction_id}:{status}'.encode()).hexdigest()[:20]
        return ProviderResult(status=status, transaction_id=transaction_id,
                              event_id=event_id, failure_reason=failure)


PROVIDERS = {'fake': FakeProvider}


def get_provider():
    name = getattr(settings, 'PAYMENT_PROVIDER', 'fake')
    try:
        return PROVIDERS[name]()
    except KeyError:
        raise ImproperlyConfigured(f"Unknown payment provider '{name}'.")