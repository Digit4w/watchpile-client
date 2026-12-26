// Sem o console preto atrás da janela no Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod api;
mod art;
mod entry;
mod library;
mod login;
mod theme;

use anyhow::Result;
use api::{Client, User};
use gpui_kit::*;
use library::Library;
use login::{LoggedIn, Login};
use std::io::Write as _;
use std::time::Duration;
use theme::ActivePalette as _;

enum Screen {
    Loading,
    Failed(String),
    Login(Entity<Login>, #[expect(dead_code)] Subscription),
    Library(Entity<Library>),
}

struct Watchpile {
    client: Client,
    screen: Screen,
}

impl Watchpile {
    fn new(client: Client, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let me = cx.background_spawn({
            let client = client.clone();
            async move { client.me() }
        });
        cx.spawn_in(window, async move |this, cx| {
            let me = me.await;
            this.update_in(cx, |this, window, cx| this.enter(me, window, cx))
                .ok();
        })
        .detach();
        Self {
            client,
            screen: Screen::Loading,
        }
    }

    fn enter(&mut self, me: Result<Option<User>>, window: &mut Window, cx: &mut Context<Self>) {
        self.screen = match me {
            Ok(Some(user)) => {
                let client = self.client.clone();
                Screen::Library(cx.new(|cx| Library::new(client, user, window, cx)))
            }
            Ok(None) => {
                let client = self.client.clone();
                let login = cx.new(|cx| Login::new(client, window, cx));
                let entered =
                    cx.subscribe_in(&login, window, |this, _, event: &LoggedIn, window, cx| {
                        this.enter(Ok(Some(event.0.clone())), window, cx);
                    });
                Screen::Login(login, entered)
            }
            Err(error) => Screen::Failed(error.to_string()),
        };
        cx.notify();
    }
}

impl Render for Watchpile {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let palette = cx.palette();
        let page = div()
            .size_full()
            .bg(palette.surface)
            .text_color(palette.ink);
        match &self.screen {
            Screen::Loading => page,
            Screen::Failed(error) => page.p_8().child(error.clone()),
            Screen::Login(login, _) => page.child(login.clone()),
            Screen::Library(library) => page.child(library.clone()),
        }
    }
}

/// O roteiro da medição, igual ao que `measure/run.mjs` aplica no Electron: 60
/// passos de 250 ms até o fim da lista. Quem mede a memória é o processo de FORA.
fn bench(view: Entity<Watchpile>, window: AnyWindowHandle, cx: &mut AsyncApp) -> Task<Result<()>> {
    let say = |line: &str| {
        println!("{line}");
        std::io::stdout().flush().ok();
    };
    cx.spawn(async move |cx| {
        let wait = |cx: &AsyncApp, ms| cx.background_executor().timer(Duration::from_millis(ms));
        wait(cx, 8000).await;
        let library = view.read_with(cx, |view, _| match &view.screen {
            Screen::Library(library) => Some(library.clone()),
            _ => None,
        });
        let library = library.ok_or_else(|| anyhow::anyhow!("The library did not open"))?;
        say("BENCH scroll");
        for step in 1..=60 {
            window.update(cx, |_, window, cx| {
                library.update(cx, |library, cx| {
                    library.scroll_to(step as f32 / 60., window, cx);
                });
            })?;
            wait(cx, 250).await;
        }
        wait(cx, 1000).await;
        let (covers, scale, size) = window.update(cx, |_, window, cx| {
            let covers = library.read(cx).covers_ready(cx);
            (covers, window.scale_factor(), window.viewport_size())
        })?;
        say(&format!(
            "BENCH end, {covers} covers on screen, scale {scale}, {}x{}",
            f32::from(size.width),
            f32::from(size.height)
        ));
        Ok(())
    })
}

fn main() {
    let origin = std::env::var("WATCHPILE_URL").unwrap_or("http://localhost:3210".to_owned());
    let client = Client::new(&origin, std::env::var("WATCHPILE_COOKIE").ok());

    gpui_kit::application()
        .with_assets(gpui_kit::assets::AllAssets)
        .run(move |cx| {
            gpui_kit::init(cx);
            theme::init(cx);
            cx.on_window_closed(|cx, _| {
                if cx.windows().is_empty() {
                    cx.quit();
                }
            })
            .detach();

            let options = WindowOptions {
                window_bounds: Some(WindowBounds::centered(None, size(px(1280.), px(800.)), cx)),
                titlebar: Some(TitlebarOptions {
                    title: Some("Watchpile".into()),
                    ..Default::default()
                }),
                ..Default::default()
            };
            let opened = gpui_kit::open_window(options, cx, move |window, cx| {
                cx.new(|cx| Watchpile::new(client, window, cx))
            });
            cx.spawn(async move |cx| {
                let (window, view) = opened.await?;
                if std::env::var_os("BENCH").is_some() {
                    bench(view, window, cx).await?;
                }
                Ok::<_, anyhow::Error>(())
            })
            .detach_and_log_err(cx);
        });
}
