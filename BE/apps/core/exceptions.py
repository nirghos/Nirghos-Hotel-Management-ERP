from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler


def api_exception_handler(exc, context):
    if isinstance(exc, DjangoValidationError):
        return Response({"error": {"code": "validation_error", "message": "; ".join(exc.messages)}}, status=400)
    response = exception_handler(exc, context)
    if response is None:
        return None
    data = response.data
    if isinstance(data, dict) and "detail" in data:
        message = str(data["detail"])
    else:
        message = _flatten(data)
    response.data = {"error": {"code": getattr(exc, "default_code", "error"), "message": message, "details": data}}
    return response


def _flatten(data):
    if isinstance(data, dict):
        return "; ".join(f"{k}: {_flatten(v)}" for k, v in data.items())
    if isinstance(data, (list, tuple)):
        return ", ".join(_flatten(v) for v in data)
    return str(data)
