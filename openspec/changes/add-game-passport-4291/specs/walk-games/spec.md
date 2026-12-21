## ADDED Requirements

### Requirement: Traveller passport
The private profile SHALL show a device passport for guests and merged progress for signed-in travellers, without child data or direct game XP.

#### Scenario: Empty passport
- **WHEN** a guest opens the profile without completions
- **THEN** three dotted slots, a first stamp action and an optional account invitation are available

#### Scenario: First completion
- **WHEN** a player downloads an activity and later marks it complete twice
- **THEN** only the first completion can stamp each bound article or place, dated by UTC day

#### Scenario: Badge progress
- **WHEN** a player completes their first eligible activity, even without a place binding
- **THEN** the first goal shows 1/1, the other goals require three distinct stamped targets and three distinct activity formats, and only the server grants badges

#### Scenario: Printable worksheet
- **WHEN** a player completes an activity of kind `worksheet`
- **THEN** no stamp is added and all three badge counters stay unchanged

#### Scenario: Daily limit
- **WHEN** four distinct places qualify on the same UTC day
- **THEN** only the first three receive stamps

#### Scenario: Route
- **WHEN** fewer than half of the tasks have been done
- **THEN** the route does not stamp a place

#### Scenario: Offline and sign-in
- **WHEN** a guest returns offline or signs in on the same device
- **THEN** previously resolved stamps remain visible to the progress owner

#### Scenario: Booklet and sharing
- **WHEN** a traveller prints or shares their passport
- **THEN** the A5 PDF contains blank spaces and sharing reveals no personal information
