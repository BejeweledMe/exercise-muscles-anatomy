import UIKit

final class StartupView: UIView {
    var onRetry: (() -> Void)?

    private let spinner = UIActivityIndicatorView(style: .medium)
    private let status = UILabel()
    private let retry = UIButton(type: .system)

    override init(frame: CGRect) {
        super.init(frame: frame)
        translatesAutoresizingMaskIntoConstraints = false
        backgroundColor = .white
        accessibilityViewIsModal = true

        // Match LaunchScreen.storyboard independently of the status and retry row.
        let mark = UIImageView(image: UIImage(named: "Brand"))
        mark.contentMode = .scaleAspectFit
        let title = UILabel()
        title.text = "Анатомия движения"
        title.textAlignment = .center
        title.textColor = UIColor(red: 0.12, green: 0.14, blue: 0.18, alpha: 1)
        title.font = .systemFont(ofSize: 24, weight: .semibold)
        title.adjustsFontSizeToFitWidth = true
        title.minimumScaleFactor = 0.8
        title.accessibilityTraits.insert(.header)

        spinner.color = UIColor(red: 0.93, green: 0.28, blue: 0.22, alpha: 1)
        spinner.isAccessibilityElement = false
        spinner.hidesWhenStopped = true
        // Leave room for the retry control on compact landscape displays.
        status.font = UIFontMetrics(forTextStyle: .subheadline).scaledFont(
            for: .systemFont(ofSize: 15), maximumPointSize: 26)
        status.adjustsFontForContentSizeCategory = true
        status.textColor = .darkGray
        status.numberOfLines = 0
        status.textAlignment = .center
        let message = UIStackView(arrangedSubviews: [spinner, status])
        message.alignment = .center
        message.spacing = 10

        var button = UIButton.Configuration.filled()
        button.title = "Повторить"
        button.baseBackgroundColor = title.textColor
        button.baseForegroundColor = .white
        button.contentInsets = .init(top: 10, leading: 24, bottom: 10, trailing: 24)
        retry.configuration = button
        retry.addAction(UIAction { [weak self] _ in self?.onRetry?() }, for: .touchUpInside)

        for element: UIView in [mark, title, message, retry] {
            element.translatesAutoresizingMaskIntoConstraints = false
            addSubview(element)
            element.centerXAnchor.constraint(equalTo: centerXAnchor).isActive = true
        }
        let safe = safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            mark.centerYAnchor.constraint(equalTo: centerYAnchor, constant: -56),
            mark.widthAnchor.constraint(equalToConstant: 72),
            mark.heightAnchor.constraint(equalToConstant: 72),
            title.centerYAnchor.constraint(equalTo: centerYAnchor, constant: 10),
            title.widthAnchor.constraint(equalTo: widthAnchor, constant: -40),
            message.topAnchor.constraint(equalTo: centerYAnchor, constant: 38),
            message.leadingAnchor.constraint(greaterThanOrEqualTo: safe.leadingAnchor, constant: 16),
            message.trailingAnchor.constraint(lessThanOrEqualTo: safe.trailingAnchor, constant: -16),
            retry.topAnchor.constraint(equalTo: message.bottomAnchor, constant: 16),
            retry.heightAnchor.constraint(greaterThanOrEqualToConstant: 48)
        ])
        showLoading()
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    func showLoading() {
        reveal()
        status.text = "Загружаем 3D-модель…"
        spinner.startAnimating()
        retry.isHidden = true
    }

    func showError() {
        reveal()
        status.text = "Не удалось загрузить 3D-модель."
        spinner.stopAnimating()
        retry.isHidden = false
        UIAccessibility.post(notification: .screenChanged, argument: status)
    }

    private func reveal() {
        layer.removeAllAnimations()
        alpha = 1
        isHidden = false
    }

    func finish() {
        guard alpha > 0 else { return }
        UIView.animate(withDuration: UIAccessibility.isReduceMotionEnabled ? 0 : 0.2) {
            self.alpha = 0
        } completion: { _ in
            guard self.alpha == 0 else { return }
            self.isHidden = true
            self.spinner.stopAnimating()
            UIAccessibility.post(notification: .screenChanged, argument: nil)
        }
    }
}
