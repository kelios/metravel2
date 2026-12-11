## Purpose

Let readers move from the article's introduction to the route sections using a predictable, accessible order.

## ADDED Requirements

### Requirement: Clear section navigation on web articles
The compact web article section controls SHALL lead with the existing Description, Map and Route points actions, when available, in that order. At 390 px the primary actions SHALL fit without clipping in the Russian interface. The reader SHALL retain access to additional actions through horizontal scrolling and keyboard navigation. The article SHALL keep a single main heading and its save action.

#### Scenario: Reader jumps to a section on mobile
- **WHEN** a reader reaches an article with a gallery and route points at 390 px
- **THEN** the three section controls are readable and focusable in the same order, and activating Map scrolls to the existing route map

#### Scenario: Article has no points on desktop
- **WHEN** a reader opens an article without points at 1440 px
- **THEN** the desktop section navigation omits Route points and offers Description alongside the existing save action and single H1

#### Scenario: Reader returns with the browser
- **WHEN** a reader leaves the article using browser Back and then returns
- **THEN** the article retains its original heading and available navigation actions
