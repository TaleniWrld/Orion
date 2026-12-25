import SwiftUI

@main
struct OrionApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
                .ignoresSafeArea(.container, edges: .bottom)
                .background(Color(red: 6 / 255, green: 21 / 255, blue: 39 / 255).ignoresSafeArea())
        }
    }
}
