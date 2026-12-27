import XCTest

final class AtlasUITests: XCTestCase {
    private let app = XCUIApplication()
    private var web: XCUIElement { app.webViews.firstMatch }

    // WebKit exposes some pressed buttons as toggles. Match their accessible names.
    private func named(_ label: String) -> XCUIElement {
        web.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch
    }

    private func visible(_ element: XCUIElement, timeout: TimeInterval = 8,
                         file: StaticString = #filePath, line: UInt = #line) {
        let ready = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "exists == YES AND isHittable == YES"), object: element)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: timeout), .completed,
                       "Expected a tappable control: \(element)", file: file, line: line)
    }

    private func pauseAfterLaunch() {
        visible(named("Выбрать упражнение"), timeout: 30)
        if named("Воспроизвести").exists { named("Воспроизвести").tap() }
        visible(named("Пауза"))
        named("Пауза").tap()
        visible(named("Воспроизвести"))
    }

    func testExerciseAnatomyAndRotation() {
        continueAfterFailure = false
        XCUIDevice.shared.orientation = .portrait
        app.launch()
        pauseAfterLaunch()
        named("Выбрать упражнение").tap()
        let row = web.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Тяга штанги в наклоне")).firstMatch
        visible(row)
        row.tap()
        visible(named("Ошибка · Локти за спиной"))
        named("Ошибка · Локти за спиной").tap()
        visible(named("Воспроизвести"))

        // The technique panel has the same accessible name as the instruction button.
        web.buttons["Техника выполнения"].tap()
        XCTAssertTrue(named("Исходное положение").waitForExistence(timeout: 8))
        named("Закрыть").tap()
        named("Анатомия").tap()
        visible(named("Изолировать"))
        named("Изолировать").tap()
        named("Мышцы").tap()
        visible(named("Скрыть мышцу"))
        named("Закрыть").tap()

        defer { XCUIDevice.shared.orientation = .portrait }
        XCUIDevice.shared.orientation = .landscapeLeft
        visible(named("Все мышцы"))
        XCTAssertGreaterThan(web.frame.width, web.frame.height)
        named("Все мышцы").tap()
        named("Техника").tap()
        visible(named("Показать направляющие"))
        XCUIDevice.shared.orientation = .portrait
        visible(named("Воспроизвести"))
        XCTAssertGreaterThan(web.frame.height, web.frame.width)
        XCTAssertTrue(named("Тяга штанги в наклоне").waitForExistence(timeout: 8))
    }

    func testRetryAfterModelFailure() {
        continueAfterFailure = false
        app.launchArguments = ["-AtlasFailOnce"]
        app.launch()
        let error = app.staticTexts["Не удалось загрузить 3D-модель."]
        XCTAssertTrue(error.waitForExistence(timeout: 30))
        app.buttons["Повторить"].firstMatch.tap()
        pauseAfterLaunch()
        XCTAssertFalse(error.exists)
    }

    func testCameraAndGuides() {
        continueAfterFailure = false
        XCUIDevice.shared.orientation = .portrait
        app.launch()
        pauseAfterLaunch()
        named("Развернуть технику").tap()
        visible(named("Свернуть"))
        let start = web.coordinate(withNormalizedOffset: CGVector(dx: 0.42, dy: 0.41))
        let end = web.coordinate(withNormalizedOffset: CGVector(dx: 0.68, dy: 0.46))
        let initial = web.screenshot().pngRepresentation
        start.press(forDuration: 0.1, thenDragTo: end)
        let turned = web.screenshot().pngRepresentation
        XCTAssertNotEqual(initial, turned, "Dragging should change the paused rendering")
        web.pinch(withScale: 1.5, velocity: 1.5)
        XCTAssertNotEqual(turned, web.screenshot().pngRepresentation, "Pinching should zoom")
        named("Сбросить ракурс").tap()
        named("Показать направляющие").tap()
        XCTAssertFalse(named("↑ Трос").exists)
        named("Показать направляющие").tap()
        XCTAssertTrue(named("↑ Трос").waitForExistence(timeout: 5))
        named("Варианты").tap()
        visible(named("Узкий хват"))
        named("Узкий хват").tap()
        named("Свернуть").tap()
        visible(named("Выбрать упражнение"))
    }
}
