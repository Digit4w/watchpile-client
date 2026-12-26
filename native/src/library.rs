use crate::api::{Client, Entry, Filters, MediaType, Sort, Status, User};
use crate::art::Covers;
use crate::entry::{EntryView, TypeInfo, icon};
use crate::theme::{ActivePalette as _, RADIUS_MD, RADIUS_SM};
use gpui_kit::component::ActiveTheme as _;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::component::menu::{DropdownMenu as _, PopupMenuItem};
use gpui_kit::component::scroll::ScrollableElement as _;
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use std::collections::{HashMap, HashSet};
use std::ops::Range;
use std::time::Duration;

const SIDEBAR: Pixels = px(240.);
const PADDING: f32 = 32.;

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum ViewMode {
    CompactList,
    List,
    CompactGrid,
    Grid,
}

impl ViewMode {
    const ALL: [Self; 4] = [Self::CompactList, Self::List, Self::CompactGrid, Self::Grid];

    fn label(self) -> &'static str {
        match self {
            Self::CompactList => "Compact list",
            Self::List => "List",
            Self::CompactGrid => "Compact grid",
            Self::Grid => "Grid",
        }
    }
}

/// Como as cartas se dividem na largura que há.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Grid {
    columns: usize,
    slot: f32,
    card: Size<Pixels>,
    gap: f32,
}

impl Grid {
    fn fit(width: f32, small: bool) -> Self {
        // As medidas da carta de `tokens.css`: altura fixa, largura elástica.
        let (min, max, height, gap) = if small {
            (100., 112.5, 150., 12.)
        } else {
            (133.33, 150., 200., 16.)
        };
        let columns = ((width + gap) / (min + gap)).floor().max(1.);
        let slot = (width - gap * (columns - 1.)) / columns;
        Self {
            columns: columns as usize,
            slot,
            card: size(px(slot.min(max)), px(height)),
            gap,
        }
    }
}

pub struct Library {
    client: Client,
    username: String,
    search: Entity<InputState>,
    covers: Entity<Covers>,
    types: Vec<MediaType>,
    hidden: Vec<String>,
    info: HashMap<String, TypeInfo>,
    filters: Filters,
    sort: Sort,
    view: ViewMode,
    entries: Vec<Entry>,
    total: Option<usize>,
    error: Option<String>,
    saving: HashSet<u64>,
    scroll: UniformListScrollHandle,
    loading: Task<()>,
    _subscriptions: Vec<Subscription>,
}

impl Library {
    pub fn new(client: Client, user: User, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let search = cx.new(|cx| InputState::new(window, cx).placeholder("Search in Library"));
        let covers = cx.new(|_| Covers::new(client.clone()));
        let subscriptions = vec![
            cx.subscribe(&search, |this, search, event: &InputEvent, cx| {
                if matches!(event, InputEvent::Change) {
                    let text = search.read(cx).value().to_string();
                    if this.filters.search != text {
                        this.filters.search = text;
                        this.reload(Duration::from_millis(250), cx);
                    }
                }
            }),
            cx.observe(&covers, |_, _, cx| cx.notify()),
        ];
        let mut this = Self {
            client: client.clone(),
            username: user.username,
            search,
            covers,
            types: Vec::new(),
            hidden: Vec::new(),
            info: HashMap::new(),
            filters: Filters::default(),
            sort: Sort::Updated,
            view: ViewMode::Grid,
            entries: Vec::new(),
            total: None,
            error: None,
            saving: HashSet::new(),
            scroll: UniformListScrollHandle::new(),
            loading: Task::ready(()),
            _subscriptions: subscriptions,
        };
        let types = cx.background_spawn(async move { client.media_types() });
        cx.spawn(async move |this, cx| {
            let types = types.await;
            this.update(cx, |this, cx| {
                match types {
                    Ok((types, hidden)) => {
                        this.info = types
                            .iter()
                            .map(|info| {
                                let icon = info.icon.clone();
                                let counts_progress = info.counts_progress;
                                (
                                    info.slug.clone(),
                                    TypeInfo {
                                        icon,
                                        counts_progress,
                                    },
                                )
                            })
                            .collect();
                        this.types = types;
                        this.hidden = hidden;
                    }
                    Err(error) => this.error = Some(error.to_string()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
        this.reload(Duration::ZERO, cx);
        this
    }

    /// Guardar a tarefa no campo cancela a anterior: a resposta velha não
    /// disputa a lista com a nova.
    fn reload(&mut self, wait: Duration, cx: &mut Context<Self>) {
        let (client, filters, sort) = (self.client.clone(), self.filters.clone(), self.sort);
        self.loading = cx.spawn(async move |this, cx| {
            cx.background_executor().timer(wait).await;
            let everything = filters == Filters::default();
            let entries = cx
                .background_spawn(async move { client.entries(&filters, sort) })
                .await;
            this.update(cx, |this, cx| {
                match entries {
                    Ok(entries) => {
                        if everything {
                            this.total = Some(entries.len());
                        }
                        this.entries = entries;
                        this.error = None;
                        // Outra lista começa do topo.
                        this.scroll.scroll_to_item(0, ScrollStrategy::Top);
                    }
                    Err(error) => this.error = Some(error.to_string()),
                }
                cx.notify();
            })
            .ok();
        });
        cx.notify();
    }

    fn set_type(&mut self, media_type: Option<String>, cx: &mut Context<Self>) {
        self.filters.media_type = media_type;
        self.reload(Duration::ZERO, cx);
    }

    fn set_status(&mut self, status: Option<Status>, cx: &mut Context<Self>) {
        self.filters.status = status;
        self.reload(Duration::ZERO, cx);
    }

    fn set_sort(&mut self, sort: Sort, cx: &mut Context<Self>) {
        self.sort = sort;
        self.reload(Duration::ZERO, cx);
    }

    fn set_view(&mut self, view: ViewMode, cx: &mut Context<Self>) {
        self.view = view;
        self.scroll = UniformListScrollHandle::new();
        cx.notify();
    }

    /// Troca a obra no lugar, sem mexer na ordem da lista.
    pub fn add_progress(&mut self, id: u64, delta: i64, cx: &mut Context<Self>) {
        if !self.saving.insert(id) {
            return;
        }
        let client = self.client.clone();
        let saved = cx.background_spawn(async move { client.add_progress(id, delta) });
        cx.spawn(async move |this, cx| {
            let saved = saved.await;
            this.update(cx, |this, cx| {
                this.saving.remove(&id);
                match saved {
                    Ok(saved) => {
                        if let Some(entry) = this.entries.iter_mut().find(|entry| entry.id == id) {
                            *entry = saved;
                        }
                    }
                    Err(error) => this.error = Some(error.to_string()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
        cx.notify();
    }

    /// Para o roteiro de medição: vai até esta fração da lista.
    pub fn scroll_to(&mut self, fraction: f32, window: &Window, cx: &mut Context<Self>) {
        let rows = self.rows(window);
        let target = (rows.saturating_sub(1) as f32 * fraction).round() as usize;
        self.scroll
            .scroll_to_item_strict(target, ScrollStrategy::Top);
        cx.notify();
    }

    pub fn covers_ready(&self, cx: &App) -> usize {
        self.covers.read(cx).ready()
    }

    fn grid(&self, window: &Window) -> Option<Grid> {
        let small = match self.view {
            ViewMode::Grid => false,
            ViewMode::CompactGrid => true,
            ViewMode::List | ViewMode::CompactList => return None,
        };
        let width = f32::from(window.viewport_size().width - SIDEBAR) - PADDING * 2.;
        Some(Grid::fit(width, small))
    }

    fn rows(&self, window: &Window) -> usize {
        let columns = self.grid(window).map_or(1, |grid| grid.columns);
        self.entries.len().div_ceil(columns)
    }

    fn render_rows(
        &mut self,
        rows: Range<usize>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Vec<AnyElement> {
        let grid = self.grid(window);
        let columns = grid.map_or(1, |grid| grid.columns);
        let first = rows.start * columns;
        let last = (rows.end * columns).min(self.entries.len());
        let visible = &self.entries[first.min(last)..last];
        let cover = grid.map_or(size(px(36.), px(54.)), |grid| grid.card);
        // A lista mede a primeira linha sozinha antes de pintar o que se vê; só
        // o segundo pedido diz o que está na tela.
        let measuring = rows == (0..1);
        self.covers.update(cx, |covers, cx| {
            if self.view == ViewMode::CompactList {
                covers.hold(&[], cover, window, cx);
            } else if !measuring {
                covers.hold(visible, cover, window, cx);
            }
        });

        let covers = self.covers.clone();
        let view = |entry| EntryView {
            entry,
            image: covers.read(cx).image(entry.id),
            media_type: self.info.get(&entry.media_type),
            saving: self.saving.contains(&entry.id),
        };
        let visible: Vec<EntryView> = visible.iter().map(view).collect();
        let Some(grid) = grid else {
            let compact = self.view == ViewMode::CompactList;
            return visible
                .iter()
                .map(|entry| {
                    div()
                        .px(px(PADDING))
                        .child(entry.row(compact, cx))
                        .into_any_element()
                })
                .collect();
        };
        let small = self.view == ViewMode::CompactGrid;
        visible
            .chunks(columns)
            .map(|chunk| {
                div()
                    .flex()
                    .px(px(PADDING))
                    .pb(px(grid.gap))
                    .gap(px(grid.gap))
                    .children(chunk.iter().map(|entry| {
                        div()
                            .w(px(grid.slot))
                            .flex()
                            .flex_none()
                            .justify_center()
                            .child(entry.card(grid.card.width, grid.card.height, small, cx))
                    }))
                    .into_any_element()
            })
            .collect()
    }

    fn sidebar(&self, cx: &App) -> impl IntoElement {
        let palette = cx.palette();
        let items = [
            ("house", "Home"),
            ("library", "Library"),
            ("layout-grid", "Piles"),
            ("search", "Search"),
        ];
        div()
            .w(SIDEBAR)
            .flex_none()
            .flex()
            .flex_col()
            .p_3()
            .gap_1()
            .border_r_1()
            .border_color(palette.line)
            .child(
                div()
                    .h_12()
                    .flex()
                    .items_center()
                    .pl_3()
                    .text_size(px(16.))
                    .font_weight(FontWeight::SEMIBOLD)
                    .child("Watchpile"),
            )
            .children(items.map(|(name, label)| {
                let on = label == "Library";
                let tint = if on { palette.ink } else { palette.muted };
                div()
                    .h_10()
                    .flex()
                    .items_center()
                    .gap_3()
                    .pl_3()
                    .rounded(RADIUS_MD)
                    .when(on, |this| this.bg(palette.raised))
                    .text_size(px(14.))
                    .text_color(tint)
                    .child(icon(name, 18., tint))
                    .child(label)
            }))
            .child(div().flex_1())
            .child(
                div()
                    .pl_3()
                    .text_size(px(13.))
                    .text_color(palette.faint)
                    .child(self.username.clone()),
            )
    }

    /// Menu de uma escolha só, com o valor atual no gatilho.
    fn menu<T: Copy + PartialEq + 'static>(
        &self,
        id: &'static str,
        value: T,
        options: Vec<(T, &'static str)>,
        choose: fn(&mut Self, T, &mut Context<Self>),
        cx: &mut Context<Self>,
    ) -> impl IntoElement {
        let current = options.iter().find(|(option, _)| *option == value);
        let library = cx.entity();
        Button::new(id)
            .ghost()
            .label(current.map_or("", |(_, label)| label))
            .dropdown_menu_with_anchor(Anchor::TopRight, move |menu, _, _| {
                options
                    .iter()
                    .fold(menu.min_w(px(208.)), |menu, &(option, label)| {
                        let library = library.clone();
                        menu.item(PopupMenuItem::new(label).checked(option == value).on_click(
                            move |_, _, cx| {
                                library.update(cx, |this, cx| choose(this, option, cx));
                            },
                        ))
                    })
            })
    }

    fn chip(
        &self,
        label: &str,
        slug: Option<&MediaType>,
        cx: &mut Context<Self>,
    ) -> impl IntoElement {
        let palette = cx.palette();
        let value = slug.map(|info| info.slug.clone());
        let on = self.filters.media_type == value;
        let tint = if on { palette.surface } else { palette.muted };
        div()
            .id(SharedString::from(format!(
                "chip-{}",
                value.as_deref().unwrap_or("all")
            )))
            .role(Role::Button)
            .aria_label(SharedString::from(label.to_owned()))
            .h_9()
            .flex()
            .flex_none()
            .items_center()
            .gap_1p5()
            .px_3()
            .rounded(RADIUS_SM)
            .border_1()
            .border_color(if on { palette.ink } else { palette.line })
            .text_size(px(14.))
            .text_color(tint)
            .cursor_pointer()
            .when(on, |this| this.bg(palette.ink))
            .when(!on, |this| this.hover(|style| style.bg(palette.raised)))
            .children(slug.map(|info| icon(&info.icon, 14., tint)))
            .child(label.to_owned())
            .on_click(cx.listener(move |this, _, _, cx| this.set_type(value.clone(), cx)))
    }

    fn header(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let palette = cx.palette();
        let count = self.total.map(|total| {
            let titles = format!("{total} {}", if total == 1 { "title" } else { "titles" });
            if self.filters == Filters::default() {
                titles
            } else {
                format!("{} of {titles}", self.entries.len())
            }
        });
        let statuses = std::iter::once((None, "Any status"))
            .chain(Status::ALL.map(|status| (Some(status), status.label())))
            .collect();
        let sorts = Sort::ALL.map(|sort| (sort, sort.label())).to_vec();
        let views = ViewMode::ALL.map(|view| (view, view.label())).to_vec();
        let selected = self.filters.media_type.as_ref();
        let types: Vec<MediaType> = self
            .types
            .iter()
            .filter(|info| !self.hidden.contains(&info.slug) || selected == Some(&info.slug))
            .cloned()
            .collect();

        div()
            .h(px(128.))
            .flex_none()
            .px(px(PADDING))
            .border_b_1()
            .border_color(palette.line)
            .child(
                div()
                    .h(px(72.))
                    .flex()
                    .items_center()
                    .gap_2()
                    .child(
                        div()
                            .text_size(px(20.))
                            .font_weight(FontWeight::SEMIBOLD)
                            .child("Library"),
                    )
                    .child(
                        div()
                            .text_size(px(14.))
                            .text_color(palette.faint)
                            .children(count),
                    )
                    .child(div().flex_1())
                    .child(
                        div()
                            .w(px(224.))
                            .child(Input::new(&self.search).prefix(icon(
                                "search",
                                15.,
                                palette.faint,
                            ))),
                    )
                    .child(self.menu(
                        "status",
                        self.filters.status,
                        statuses,
                        Self::set_status,
                        cx,
                    ))
                    .child(self.menu("sort", self.sort, sorts, Self::set_sort, cx))
                    .child(self.menu("view", self.view, views, Self::set_view, cx)),
            )
            .child(
                div()
                    .h(px(56.))
                    .flex()
                    .items_center()
                    .gap_2()
                    .overflow_hidden()
                    .child(self.chip("All", None, cx))
                    .children(
                        types
                            .iter()
                            .map(|info| self.chip(&info.plural, Some(info), cx).into_any_element())
                            .collect::<Vec<_>>(),
                    ),
            )
    }

    fn columns(&self, cx: &App) -> impl IntoElement {
        let palette = cx.palette();
        let compact = self.view == ViewMode::CompactList;
        let fixed = |width: f32| div().w(px(width)).flex_none();
        div()
            .h_8()
            .flex_none()
            .flex()
            .items_center()
            .gap_3()
            .mx(px(PADDING))
            .px_2()
            .border_b_1()
            .border_color(palette.line)
            .text_size(px(11.))
            .text_color(palette.faint)
            .child(fixed(if compact { 18. } else { 66. }))
            .child(div().flex_1().child("TITLE"))
            .child(fixed(80.).child("STATUS"))
            .child(fixed(96.).child("ADDED"))
            .child(fixed(48.).child("RATING"))
            .child(fixed(144.).text_center().child("PROGRESS"))
    }
}

impl Render for Library {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let palette = cx.palette();
        let rows = self.rows(window);
        let note = |text: String| {
            div()
                .px(px(PADDING))
                .pb_2()
                .text_size(px(14.))
                .text_color(palette.muted)
                .child(text)
        };
        let is_list = matches!(self.view, ViewMode::List | ViewMode::CompactList);
        if rows == 0 {
            self.covers.update(cx, |covers, cx| {
                covers.hold(&[], Size::default(), window, cx)
            });
        }
        div()
            .size_full()
            .flex()
            .bg(palette.surface)
            .text_color(palette.ink)
            .font_family(cx.theme().font_family.clone())
            .child(self.sidebar(cx))
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .flex()
                    .flex_col()
                    .child(self.header(cx))
                    .child(
                        div()
                            .flex_1()
                            .min_h_0()
                            .flex()
                            .flex_col()
                            .pt_4()
                            .children(self.error.clone().map(note))
                            .when(self.total.is_some() && rows == 0, |this| {
                                this.child(note(if self.filters == Filters::default() {
                                    "Your library is empty".to_owned()
                                } else {
                                    "No titles match".to_owned()
                                }))
                            })
                            .when(is_list && rows > 0, |this| this.child(self.columns(cx)))
                            .when(rows > 0, |this| {
                                this.child(
                                    div()
                                        .relative()
                                        .flex_1()
                                        .min_h_0()
                                        .child(
                                            uniform_list(
                                                "entries",
                                                rows,
                                                cx.processor(Self::render_rows),
                                            )
                                            .track_scroll(&self.scroll)
                                            .size_full(),
                                        )
                                        .vertical_scrollbar(&self.scroll),
                                )
                            }),
                    ),
            )
    }
}

#[cfg(test)]
mod tests {
    use super::Grid;

    #[test]
    fn grid_fills_the_width_and_keeps_the_card_within_its_limits() {
        for width in [300., 700., 976., 1500., 2256.] {
            for small in [false, true] {
                let grid = Grid::fit(width, small);
                let columns = grid.columns as f32;
                let used = grid.slot * columns + grid.gap * (columns - 1.);
                assert!((used - width).abs() < 0.01, "{width}");
                let limit = if small { 112.5 } else { 150. };
                assert!(f32::from(grid.card.width) <= limit);
            }
        }
        assert_eq!(Grid::fit(976., false).columns, 6);
    }
}
