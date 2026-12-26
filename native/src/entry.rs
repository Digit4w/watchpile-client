//! A carta e a linha de uma obra, nas formas de `/library`.
use crate::api::{Entry, Status};
use crate::library::Library;
use crate::theme::{ActivePalette as _, DISABLED, RADIUS_MD, RADIUS_SM};
use gpui_kit::component::ActiveTheme as _;
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use std::sync::Arc;

const CARD: &str = "entry-card";

pub fn icon(name: &str, size: f32, color: Hsla) -> Svg {
    svg()
        .path(format!("icons/{name}.svg"))
        .size(px(size))
        .flex_none()
        .text_color(color)
}

/// O que a carta precisa saber do TIPO da obra.
#[derive(Clone)]
pub struct TypeInfo {
    pub icon: String,
    pub counts_progress: bool,
}

pub struct EntryView<'a> {
    pub entry: &'a Entry,
    pub image: Option<Arc<RenderImage>>,
    /// `None` enquanto o vocabulário não chegou.
    pub media_type: Option<&'a TypeInfo>,
    pub saving: bool,
}

impl EntryView<'_> {
    fn type_icon(&self, size: f32, color: Hsla) -> Svg {
        let name = self.media_type.map_or("shapes", |info| &info.icon);
        icon(name, size, color)
    }

    fn art(
        &self,
        width: Pixels,
        height: Pixels,
        radius: Pixels,
        initial: f32,
        cx: &App,
    ) -> AnyElement {
        if let Some(image) = &self.image {
            return img(image.clone())
                .w(width)
                .h(height)
                .rounded(radius)
                .object_fit(ObjectFit::Cover)
                .into_any_element();
        }
        let palette = cx.palette();
        div()
            .w(width)
            .h(height)
            .flex()
            .flex_none()
            .items_center()
            .justify_center()
            .rounded(radius)
            .bg(linear_gradient(
                135.,
                linear_color_stop(palette.raised, 0.),
                linear_color_stop(palette.line, 1.),
            ))
            .text_size(px(initial))
            .font_weight(FontWeight::MEDIUM)
            .text_color(palette.faint)
            .children(
                self.entry
                    .title
                    .chars()
                    .next()
                    .map(|c| c.to_uppercase().to_string()),
            )
            .into_any_element()
    }

    fn step(&self, name: &'static str, delta: i64, cx: &mut Context<Library>) -> Stateful<Div> {
        let palette = cx.palette();
        let entry = self.entry;
        let at_limit = if delta < 0 {
            entry.progress <= 0
        } else {
            entry.total.is_some_and(|total| entry.progress >= total)
        };
        let disabled = at_limit || self.saving;
        let id = entry.id;
        div()
            .id((name, id as usize))
            .role(Role::Button)
            .aria_label(if delta < 0 {
                "Decrease progress"
            } else {
                "Increase progress"
            })
            .size(px(28.))
            .flex()
            .flex_none()
            .items_center()
            .justify_center()
            .rounded(RADIUS_SM)
            .child(icon(name, 14., palette.muted))
            .when(disabled, |this| this.opacity(DISABLED))
            .when(!disabled, |this| {
                this.cursor_pointer()
                    .hover(|style| style.bg(palette.raised))
                    .on_click(cx.listener(move |this, _, _, cx| this.add_progress(id, delta, cx)))
            })
    }

    fn progress(&self, wide: bool, cx: &mut Context<Library>) -> Div {
        let palette = cx.palette();
        let entry = self.entry;
        let row = div().h(px(28.)).flex().items_center().justify_center();
        let Some(info) = self.media_type else {
            return row;
        };
        // Uma unidade só também não tem o que contar (`domain/shows-counter.ts`).
        if !info.counts_progress || entry.total == Some(1) {
            return row.when(!wide, |this| {
                this.text_size(px(11.))
                    .text_color(palette.muted)
                    .child(entry.status.label())
            });
        }
        let total = entry
            .total
            .map_or("?".to_owned(), |total| total.to_string());
        row.child(self.step("minus", -1, cx))
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .text_center()
                    .truncate()
                    .font_family(cx.theme().mono_font_family.clone())
                    .text_size(px(if wide { 12. } else { 11. }))
                    .text_color(if wide { palette.ink } else { palette.muted })
                    .child(format!("{} / {total}", entry.progress)),
            )
            .child(self.step("plus", 1, cx))
    }

    pub fn card(
        &self,
        width: Pixels,
        height: Pixels,
        small: bool,
        cx: &mut Context<Library>,
    ) -> AnyElement {
        let palette = cx.palette();
        let entry = self.entry;
        let seal = || {
            div()
                .flex()
                .items_center()
                .justify_center()
                .p_1()
                .rounded(RADIUS_SM)
                .bg(palette.glass)
        };
        let done = (entry.status == Status::Completed)
            .then(|| seal().child(icon("check", 10., palette.ink)));
        let (done_left, done_right) = if small { (None, done) } else { (done, None) };
        let rating = entry.rating.filter(|_| !small).map(|rating| {
            seal()
                .gap_0p5()
                .px_1p5()
                .child(icon("star", 9., palette.ink))
                .child(
                    div()
                        .text_size(px(10.))
                        .line_height(px(12.))
                        .text_color(palette.ink)
                        .child(format!("{rating:.1}")),
                )
        });

        div()
            .id(("entry", entry.id as usize))
            .group(CARD)
            .relative()
            .flex_none()
            .w(width)
            .h(height)
            .rounded(RADIUS_MD)
            .child(self.art(width, height, RADIUS_MD, if small { 24. } else { 30. }, cx))
            .child(
                div()
                    .absolute()
                    .top_1p5()
                    .right_1p5()
                    .flex()
                    .flex_col()
                    .gap_1()
                    .child(seal().child(self.type_icon(if small { 11. } else { 12. }, palette.ink)))
                    .children(done_right),
            )
            .child(
                div()
                    .absolute()
                    .top_1p5()
                    .left_1p5()
                    .flex()
                    .items_center()
                    .gap_1()
                    .children(rating)
                    .children(done_left),
            )
            .child(
                div()
                    .absolute()
                    .left_0()
                    .right_0()
                    .bottom_0()
                    .flex()
                    .flex_col()
                    .gap_0p5()
                    .px_2()
                    .pt(px(if small { 24. } else { 32. }))
                    .pb(px(if small { 6. } else { 8. }))
                    .rounded_b(RADIUS_MD)
                    .bg(linear_gradient(
                        0.,
                        linear_color_stop(palette.surface, 0.35),
                        linear_color_stop(palette.surface.opacity(0.), 1.),
                    ))
                    .when(small, |this| {
                        this.invisible().group_hover(CARD, |style| style.visible())
                    })
                    .child(
                        div()
                            .truncate()
                            .text_size(px(if small { 11. } else { 12. }))
                            .line_height(px(16.))
                            .font_weight(FontWeight::MEDIUM)
                            .text_color(palette.ink)
                            .when(!small, |this| {
                                this.group_hover(CARD, |style| style.underline())
                            })
                            .child(entry.title.clone()),
                    )
                    .when(!small, |this| this.child(self.progress(false, cx))),
            )
            .into_any_element()
    }

    pub fn row(&self, compact: bool, cx: &mut Context<Library>) -> AnyElement {
        let palette = cx.palette();
        let entry = self.entry;
        let cell = |width: f32| {
            div()
                .w(px(width))
                .flex_none()
                .truncate()
                .text_size(px(12.))
                .text_color(palette.muted)
        };
        div()
            .id(("entry", entry.id as usize))
            .w_full()
            .h(px(if compact { 36. } else { 56. }))
            .flex()
            .items_center()
            .gap_3()
            .px_2()
            .rounded(if compact { RADIUS_SM } else { RADIUS_MD })
            .hover(|style| style.bg(palette.card))
            .child(self.type_icon(18., palette.faint))
            .when(!compact, |this| {
                this.child(self.art(px(36.), px(54.), RADIUS_SM, 12., cx))
            })
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .truncate()
                    .text_size(px(14.))
                    .text_color(palette.ink)
                    .child(entry.title.clone()),
            )
            .child(cell(80.).child(entry.status.label()))
            .child(
                cell(96.)
                    .text_color(palette.faint)
                    .child(added(&entry.created_at)),
            )
            .child(cell(48.).children(entry.rating.map(|rating| format!("{rating:.1}"))))
            .child(self.progress(true, cx).w(px(144.)).flex_none())
            .into_any_element()
    }
}

/// "Aug 12, 2026", como o `Intl` do client web em inglês, no fuso de quem lê.
fn added(iso: &str) -> String {
    chrono::DateTime::parse_from_rfc3339(iso)
        .map(|date| {
            date.with_timezone(&chrono::Local)
                .format("%b %-d, %Y")
                .to_string()
        })
        .unwrap_or_default()
}
