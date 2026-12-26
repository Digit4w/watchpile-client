use crate::api::{Client, User};
use crate::theme::ActivePalette as _;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::component::{Disableable as _, Sizable as _};
use gpui_kit::*;

pub struct LoggedIn(pub User);

pub struct Login {
    client: Client,
    username: Entity<InputState>,
    password: Entity<InputState>,
    sending: bool,
    error: Option<&'static str>,
    _subscriptions: Vec<Subscription>,
}

impl EventEmitter<LoggedIn> for Login {}

impl Login {
    pub fn new(client: Client, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let username = cx.new(|cx| InputState::new(window, cx));
        let password = cx.new(|cx| InputState::new(window, cx).masked(true));
        let submit = |this: &mut Self, _, event: &InputEvent, cx: &mut Context<Self>| {
            if matches!(event, InputEvent::PressEnter { .. }) {
                this.submit(cx);
            }
        };
        let subscriptions = vec![
            cx.subscribe(&username, submit),
            cx.subscribe(&password, submit),
        ];
        Self {
            client,
            username,
            password,
            sending: false,
            error: None,
            _subscriptions: subscriptions,
        }
    }

    fn submit(&mut self, cx: &mut Context<Self>) {
        if self.sending {
            return;
        }
        self.sending = true;
        self.error = None;
        cx.notify();
        let client = self.client.clone();
        let username = self.username.read(cx).value();
        let password = self.password.read(cx).unmask_value();
        let login = cx.background_spawn(async move { client.login(&username, &password) });
        cx.spawn(async move |this, cx| {
            let login = login.await;
            this.update(cx, |this, cx| {
                this.sending = false;
                match login {
                    Ok(Some(user)) => cx.emit(LoggedIn(user)),
                    Ok(None) => this.error = Some("Incorrect username or password."),
                    Err(_) => this.error = Some("Couldn't reach the server. Try again."),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }
}

impl Render for Login {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let palette = cx.palette();
        let field = |label: &'static str, input: Input| {
            div()
                .flex()
                .flex_col()
                .gap_1p5()
                .text_size(px(13.))
                .text_color(palette.muted)
                .child(label)
                .child(input)
        };
        div()
            .size_full()
            .flex()
            .items_center()
            .justify_center()
            .child(
                div()
                    .w(px(320.))
                    .flex()
                    .flex_col()
                    .gap_4()
                    .child(
                        div()
                            .text_size(px(20.))
                            .font_weight(FontWeight::SEMIBOLD)
                            .child("Welcome back"),
                    )
                    .child(field("Username", Input::new(&self.username)))
                    .child(field("Password", Input::new(&self.password).mask_toggle()))
                    .child(
                        Button::new("log-in")
                            .primary()
                            .large()
                            .label("Log in")
                            .disabled(self.sending)
                            .on_click(cx.listener(|this, _, _, cx| this.submit(cx))),
                    )
                    .children(self.error.map(|error| {
                        div()
                            .text_size(px(13.))
                            .text_color(palette.muted)
                            .child(error)
                    })),
            )
    }
}
