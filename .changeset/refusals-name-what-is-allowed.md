---
"@surfaces-ui/document": minor
"@surfaces-ui/spec": minor
---

A refused component says what would have been accepted.

- **Changed: validation messages name what is allowed.** `validateComponent` and `validateMessage` used to pass on the validator's own words ("Invalid input", "Invalid option: expected one of …"). A wrong value now lists the allowed ones (`variant must be one of "h1", "h2", …`), a number out of range says its range (`pageSize must be an integer from 1 to 100.`), a missing prop says what to give, and an unknown key lists the keys the component takes and the closest match (`"varient" is probably "variant"`). Messages written by hand on a schema are unchanged. Code that matched the old wording must match the new.
