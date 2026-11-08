# About, customer feedback and registration invitation

Approved direction: image-led About; separate website and food feedback pages; feedback stored in the backend and handled by ADMIN/MANAGER in admin; registration invitation after 30 seconds with a seven-day dismissal cooldown.

## Implementation
- Preserve existing fonts, semantic colours, header/footer and EN/VI localization. Use existing restaurant/dish photography.
- Add public POST /feedback, protected paginated GET /feedback/admin and PATCH /feedback/admin/:id. Validate trimmed bounded input, rate-limit public submissions, expose only the receipt id publicly.
- Add a dedicated Prisma Feedback model and additive SQL migration. Do not apply migrations to an unidentified database.
- Reuse one form for /feedback/website and /feedback/food, with category-specific context. Anonymous submission allowed; optional contact details. Preserve input on failure and confirm only after persistence succeeds.
- Add admin feedback view with category/status filters, pagination, full details, status updates and internal notes. Existing roles unchanged; new view restricted to ADMIN/MANAGER in UI and API.
- Popup appears only on home/about/menu for signed-out visitors, waits while another dialog or a form control is active, closes on navigation/auth, remembers dismissal, links to real registration. No invented promotion.

## Verification
- Test boundary validation, pagination and API authorization; popup delay, dismissal and route exclusions; form submission/error recovery.
- Run client tests, typecheck, scoped ESLint and localization audit; backend tests/typecheck; admin typecheck, lint and localization audit.
- Browser emulation at phone/tablet/desktop; inspect photography, overflow, form states, popup keyboard behavior and admin permissions with test data.
- Deployment requires applying the additive migration and deploying backend/admin/client together.
