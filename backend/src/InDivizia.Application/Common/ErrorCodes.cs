namespace InDivizia.Application.Common;

public static class ErrorCodes
{
    public const string ModelValidation = "MODEL_VALIDATION";
    public const string InvalidJson = "INVALID_JSON";
    public const string TokenMissing = "TOKEN_MISSING";
    public const string TokenInvalid = "TOKEN_INVALID";
    public const string UnauthorizedUser = "UNAUTHORIZED_USER";
    public const string EventNotFound = "EVENT_NOT_FOUND";
    public const string ExpenseNotFound = "EXPENSE_NOT_FOUND";
    public const string EventNameRequired = "EVENT_NAME_REQUIRED";
    public const string NameTooLong = "NAME_TOO_LONG";
    public const string DescriptionTooLong = "DESCRIPTION_TOO_LONG";
    public const string ReceiptPathTooLong = "RECEIPT_PATH_TOO_LONG";
    public const string EventTypeInvalid = "EVENT_TYPE_INVALID";
    public const string EventModeInvalid = "EVENT_MODE_INVALID";
    public const string EstimatedPeopleInvalid = "ESTIMATED_PEOPLE_INVALID";
    public const string CategoryInvalid = "CATEGORY_INVALID";
    public const string AmountNegative = "AMOUNT_NEGATIVE";
    public const string AmountInvalidDecimals = "AMOUNT_INVALID_DECIMALS";
    public const string AmountTooLarge = "AMOUNT_TOO_LARGE";
    public const string TooManyPeople = "TOO_MANY_PEOPLE";
    public const string TooManyAliases = "TOO_MANY_ALIASES";
    public const string AliasInvalid = "ALIAS_INVALID";
    public const string TooManyExpenses = "TOO_MANY_EXPENSES";
    public const string ExpenseListEmpty = "EXPENSE_LIST_EMPTY";
    public const string ExpensePaidByRequired = "EXPENSE_PAID_BY_REQUIRED";
    public const string BatchEmpty = "BATCH_EMPTY";
    public const string BatchInvalidCount = "BATCH_INVALID_COUNT";
    public const string SplitValidationError = "SPLIT_VALIDATION_ERROR";
    public const string RateLimitExceeded = "RATE_LIMIT_EXCEEDED";
    public const string DatabaseUnavailable = "DATABASE_UNAVAILABLE";
    public const string InternalError = "INTERNAL_ERROR";
}
