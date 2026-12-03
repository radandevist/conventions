# @radandevist/conventions

## 0.2.0

### Minor Changes

- aee4a65: Add a naming rule to the design patterns page: a class that plays a pattern ends with the pattern's name (`ZIndexNodeVisitor`, `RetryingEmailSenderDecorator`), the service stays the facade, ports keep `I` + role.

## 0.1.1

### Patch Changes

- cb57755: Update the PublyApp examples in the design patterns rule: the publish job now calls `SocialPublishService`, and e-mails are split by domain over one sending path.
