## 1. Contract and regression evidence

- [x] 1.1 Inventory server loaders that read quest data and separate secondary blocks from quest pages.
- [x] 1.2 Add RED tests on the real Expo response scope: home discovery failure, healthy answer, quest-page refusal and request isolation.

## 2. Producer implementation

- [x] 2.1 Return the empty home discovery with `Cache-Control: no-store` and the degraded marker from the home view only.
- [x] 2.2 Run focused Jest and scoped static checks; keep client bundle sources unchanged.

## 3. Delivery-owner acceptance

- [ ] 3.1 Complete the independent code-review gate on the full task diff.
- [ ] 3.2 Probe the local SSR renderer with a failing quest API: `/` and an article answer 200 without the quest block and with `no-store`.
- [ ] 3.3 After publication verify the deployed SHA and the normal home page and article: quest block present, cache headers unchanged.
- [ ] 3.4 Run final OpenSpec validation and archive after acceptance.
